// The built app in a real browser against a stand-in for the database, whose
// responses are the generated fixtures (real output of the SQL functions).
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'
import { checkInWidgetKeys, goalWidgetKeys } from '../src/lib/config/compatibility.ts'
import { compose } from '../src/lib/page/compose.ts'
import { goalTests } from './goals.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const temporaryRoot = tmpdir()
const output = await mkdtemp(join(temporaryRoot, 'daily-bread-browser-'))
const mockOrigin = 'https://daily-bread-fixture.invalid'
const sessionKey = 'sb-daily-bread-fixture-auth-token'
const base = '/Daily-Bread/'
const userId = '11000000-0000-4000-a000-000000000001'
const invite = '1'.repeat(64)
const account = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'member@example.invalid',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [] }
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')

const fixtureDirectory = new URL('./fixtures/', import.meta.url)
const read = (name) => JSON.parse(readFileSync(new URL(name, fixtureDirectory), 'utf8'))
const scenarios = readdirSync(fixtureDirectory).filter((name) => /^\d\d-.*\.json$/.test(name)).sort().map(read)
const scenario = (number) => structuredClone(scenarios[number - 1])
const emptyFeed = () => ({ items: [], next_cursor: null })
// A request that gets no answer, as when the connection drops.
const lost = Symbol('lost')
const refused = (status, code, details) => ({ refusal: { status, body: { code, details, hint: null, message: details } } })

function authSession() {
  const now = Math.floor(Date.now() / 1000)
  // Far ahead, so tests that fast-forward the clock stay signed in.
  const expires = now + 10 * 365 * 86400
  const encode = (part) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const accessToken = [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ sub: userId, role: account.role, iat: now, exp: expires }),
    encode('fixture'),
  ].join('.')
  return { access_token: accessToken, refresh_token: 'fixture-refresh', expires_in: expires - now,
    expires_at: expires, token_type: 'bearer', user: account }
}

function overviewOf(page) {
  const field = page.check_in.widgets.participation_current
  const period = page.check_in.period
  return {
    group_id: page.group.id, name: page.group.name, icon_key: page.group.icon_key, role: page.viewer.role,
    time_zone: page.time_zone, member_count: page.group.member_count,
    check_in: {
      period: period && { date: period.date, opens_at: period.opens_at, closes_at: period.closes_at },
      credited: page.check_in.me.credited, eligible: field?.eligible ?? 0, credited_count: field?.credited ?? 0,
    },
  }
}

// The state the stand-in answers from. Tests change it as the server would.
const world = (extra = {}) => ({ page: null, feed: emptyFeed(), history: null, groups: null, handlers: {}, calls: [], errors: [], ...extra })
const groupWorld = (number, name, extra = {}) => {
  const data = scenario(number)
  return world({
    page: data.pages[name], feed: data.feeds?.[name] ?? emptyFeed(),
    history: data.checkInHistories?.[name] ?? null, ...extra,
  })
}

function answer(state, name, args) {
  if (state.handlers[name]) return state.handlers[name](args)
  switch (name) {
    case 'get_my_groups_overview': return state.groups ?? (state.page ? [overviewOf(state.page)] : [])
    case 'get_group_page': return state.page?.group.id === args.group_id ? state.page : refused(403, '42501', null)
    case 'get_community_feed': return state.feed
    case 'get_check_in_history': return state.history
    case 'list_group_members_for_owner': return [
      { display_name: 'Group owner', role: 'owner', is_you: true, member_id: userId, joined_at: null },
    ]
    case 'list_group_members': return [
      { display_name: 'Group owner', role: 'owner', is_you: false },
      { display_name: null, role: 'member', is_you: true },
    ]
    default: return undefined
  }
}

const called = (state, name) => state.calls.filter((call) => call.name === name)
const writes = (state) => state.calls.filter((call) => !/^(get|list|preview)_/.test(call.name))

async function serve(context, origin, current) {
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.continue()
    const state = current()
    if (url.origin !== mockOrigin) {
      state.errors.push('Unexpected request to ' + url.hostname)
      return route.abort()
    }
    const cors = {
      'access-control-allow-origin': origin,
      'access-control-allow-headers': route.request().headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const endpoint = url.pathname.split('/').at(-1)
    let data
    if (url.pathname.includes('/auth/')) {
      data = endpoint === 'token' ? authSession() : endpoint === 'user' ? account : {}
    } else if (url.pathname.includes('/rpc/')) {
      const args = route.request().method() === 'POST' ? route.request().postDataJSON() ?? {} : {}
      state.calls.push({ name: endpoint, args })
      data = await answer(state, endpoint, args)
    } else if (endpoint === 'group_members') {
      data = [{ joined_at: '2026-11-05T14:20:00.123456+00:00' }]
    }
    if (data === lost) return route.abort('failed')
    if (data === undefined) {
      state.errors.push('Unexpected API endpoint ' + endpoint)
      return route.abort()
    }
    if (data?.refusal) return route.fulfill({ status: data.refusal.status, headers: cors, json: data.refusal.body })
    return route.fulfill({ headers: cors, json: data })
  })
}

let browser
let server
let origin
let app

// A fresh browser context, signed in unless asked otherwise.
async function using(state, options, run) {
  const { signedIn = true, clock = false, ...settings } = options
  const context = await browser.newContext({ timezoneId: 'America/Chicago', ...settings })
  const holder = { state }
  const failures = []
  try {
    await serve(context, origin, () => holder.state)
    if (signedIn) {
      await context.addInitScript(([key, value]) => {
        if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, value)
      }, [sessionKey, JSON.stringify(authSession())])
    }
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', (error) => failures.push(error.message))
    page.on('console', (message) => {
      // Dropped requests are part of these tests; anything else is not.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) failures.push(message.text())
    })
    if (clock) await page.clock.install()
    await run(page, holder)
    assert.deepEqual([...failures, ...holder.state.errors], [])
  } finally {
    await context.close()
  }
}

const groupUrl = (state) => `${app}groups/${state.page.group.id}`

async function openGroup(page, state) {
  await page.goto(groupUrl(state))
  await page.getByRole('heading', { level: 1, name: state.page.group.name }).waitFor()
  await page.getByRole('status', { name: 'Loading the community' }).waitFor({ state: 'detached' })
}

async function accessible(page, label) {
  await page.addScriptTag({ path: axePath })
  // Entrances start transparent; measure what stays on screen.
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))))
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })
    return result.violations.map((violation) =>
      `${violation.id}: ${violation.nodes.slice(0, 3).map((node) => node.target.join(' ')).join(' | ')}`)
  })
  assert.deepEqual(violations, [], label)
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

async function enter(field, value) {
  await field.fill('')
  await field.pressSequentially(value)
  assert.equal(await field.inputValue(), value)
}

async function signIn(page) {
  await page.waitForFunction(() => document.activeElement?.tagName === 'MAIN')
  const email = page.getByLabel('Email')
  await enter(email, account.email)
  await enter(page.getByLabel('Password'), 'fixture-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((url) => url.pathname !== base + 'sign-in', { timeout: 60000 })
}

async function todayRoutine() {
  const day = '2026-12-03'
  const habits = new Set()
  let joined = false
  const routine = () => ({
    day, time_zone: 'America/Chicago',
    server_now: day + 'T18:00:00Z', next_day_at: '2026-12-04T06:00:00Z', checked_in_today: true,
    days: Array.from({ length: 7 }, (_, i) => {
      const date = new Date(day)
      date.setUTCDate(date.getUTCDate() - 6 + i)
      return { day: date.toISOString().slice(0, 10), habits: i === 6 ? [...habits] : [] }
    }),
  })
  const challenge = () => ({ joined_on: joined ? day : null, completed_days: Number(joined && habits.has('read')) })
  const state = world({ handlers: {
    get_today_routine: routine,
    set_today_habit: ({ expected_day, habit_key, is_completed }) => {
      assert.equal(expected_day, day)
      if (is_completed) habits.add(habit_key)
      else habits.delete(habit_key)
      return routine()
    },
    get_scripture_challenge: challenge,
    set_scripture_challenge: ({ expected_day, joined: requested }) => {
      assert.equal(expected_day, day)
      joined = requested
      return challenge()
    },
  } })

  await using(state, { viewport: { width: 360, height: 740 } }, async (page) => {
    await page.goto(app)
    await page.getByRole('button', { name: 'Open navigation' }).click()
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Today' }).click()
    await page.getByText('0 of 3 complete', { exact: true }).waitFor()
    assert.equal(page.url(), app + 'today')
    const history = page.getByRole('list', { name: 'Daily routine history' })
    assert.equal(await history.getByRole('listitem').count(), 7)
    await page.getByText('You checked in with a group today.', { exact: true }).waitFor()
    const read = page.getByRole('checkbox', { name: 'Read the Bible' })
    await read.click()
    await page.getByText('1 of 3 complete', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Join challenge' }).click()
    await page.getByText('1 of 7 reading days', { exact: true }).waitFor()
    await page.reload()
    await page.getByText('1 of 7 reading days', { exact: true }).waitFor()
    assert.equal(await read.isChecked(), true)
    await read.click()
    await page.getByText('0 of 7 reading days', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Leave challenge' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Leave challenge' }).click()
    await page.getByRole('button', { name: 'Join challenge' }).waitFor()
  })
  console.log('Passed mobile Today navigation, habit persistence and undo, and Scripture challenge enrollment.')
}

async function signInAndAccountFlows() {
  const direct = groupWorld(1, 'reactor')
  await using(direct, { signedIn: false }, async (page) => {
    const address = groupUrl(direct) + '?ref=smoke'
    await page.goto(address)
    const forgot = page.getByRole('button', { name: 'Forgot password?' })
    await forgot.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Reset your password' }).waitFor()
    await page.waitForFunction(() => document.activeElement?.tagName === 'MAIN')
    await page.getByRole('button', { name: /sign in/i }).last().click()
    await signIn(page)
    await page.getByRole('heading', { level: 1, name: direct.page.group.name }).waitFor()
    assert.equal(page.url(), address)
  })
  console.log('Passed return to the group after the password screen detour.')

  await using(world({ groups: [] }), { signedIn: false }, async (page) => {
    const session = authSession()
    const fragment = new URLSearchParams({
      type: 'recovery', access_token: session.access_token, refresh_token: session.refresh_token,
      expires_at: String(session.expires_at), expires_in: String(session.expires_in), token_type: session.token_type,
    })
    await page.goto(app + '#' + fragment)
    await page.getByRole('heading', { name: 'Choose a new password' }).waitFor()
    await page.reload()
    await page.getByRole('heading', { name: 'Choose a new password' }).waitFor()
    await enter(page.getByLabel(/^New password/), 'fixture-new-password')
    await enter(page.getByLabel(/^Confirm new password/), 'fixture-new-password')
    await page.getByRole('button', { name: 'Update password' }).click()
    await page.getByRole('button', { name: 'Continue to Daily Bread' }).click()
    await page.getByRole('heading', { name: 'My groups' }).waitFor()
  })
  console.log('Passed recovery callback, reload, and password update.')

  const joining = groupWorld(1, 'reactor', { groups: [] })
  joining.page.viewer = { ...joining.page.viewer, role: 'member', can_manage: false }
  let joined = false
  joining.handlers = {
    preview_group_invite: () => ({ group_id: joining.page.group.id, group_name: joining.page.group.name,
      expires_at: '2099-12-31T00:00:00Z', already_member: joined }),
    join_group_by_invite: () => { joined = true; joining.groups = null; return { id: joining.page.group.id } },
    leave_group: () => { joined = false; joining.groups = []; return true },
  }
  await using(joining, { signedIn: false, viewport: { width: 320, height: 667 } }, async (page) => {
    await page.goto(app + '#invite=' + invite)
    await page.getByText(/Sign in to review your group invitation/).waitFor()
    await page.reload()
    await page.getByText(/Sign in to review your group invitation/).waitFor()
    await signIn(page)
    await page.getByRole('button', { name: 'Join group', exact: true }).click()
    await page.getByRole('heading', { level: 1, name: joining.page.group.name }).waitFor()
    assert.equal(page.url(), groupUrl(joining))
    assert.equal(called(joining, 'join_group_by_invite').length, 1)
    assert.ok(await overflow(page) <= 0)
    await page.getByRole('button', { name: /members$/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Members' })
    await dialog.getByText('Group member (you)').waitFor()
    assert.equal(await dialog.getByRole('link', { name: 'Manage group' }).count(), 0)
    await dialog.getByRole('button', { name: 'Leave group', exact: true }).click()
    await page.getByRole('button', { name: 'Leave this group' }).click()
    await page.getByRole('heading', { name: 'My groups' }).waitFor()
    await page.getByText(/Start a group and invite the people/).waitFor()
  })
  console.log('Passed mobile invite, sign-in, joining, members, and leaving.')
}

// Every generated page, at a desktop and a phone width.
async function composition() {
  const audited = new Set(['1/reactor', '2/loggedOnly', '3/owner', '5/member', '6/creator', '8/offDay', '11/achieved',
    '13/firstCycle', '18/maximum', '19/owner', '22/beforeMidnight'])
  let pages = 0
  for (const width of [1280, 360]) {
    await using(world(), { viewport: { width, height: 800 } }, async (page, holder) => {
      for (const data of scenarios) {
        for (const name of Object.keys(data.pages)) {
          const label = `${data.scenario}/${name} at ${width}`
          const state = groupWorld(data.scenario, name)
          holder.state = state
          await openGroup(page, state)
          pages += 1
          const regions = await page.locator('[data-region]').evaluateAll((nodes) => nodes.map((node) => node.dataset.region))
          const layout = compose(state.page)
          assert.deepEqual(regions, layout.regions, label)
          assert.equal(await page.locator('h1').count(), 1, label)
          const widgets = state.page.check_in.widgets
          assert.deepEqual(await page.locator('[data-region="accountability"] [data-widget]')
            .evaluateAll((nodes) => nodes.map((node) => node.dataset.widget)),
            checkInWidgetKeys.filter((key) => key !== 'participation_current' && widgets[key]), label)
          // Each goal on screen draws exactly its selected widgets, in order, once.
          const shown = [layout.featured, ...layout.shared, ...(layout.personal?.yours ?? [])].filter(Boolean)
          assert.deepEqual(
            await page.locator('article[data-goal]').evaluateAll((nodes) => nodes.map((node) =>
              [node.dataset.goal, [...node.querySelectorAll('[data-widget]')].map((tile) => tile.dataset.widget)])),
            shown.map((goal) => [goal.id, goalWidgetKeys.filter((key) => goal.widgets[key] !== undefined)]), label)
          assert.equal(await page.locator('#participation-heading').count(), widgets.participation_current ? 1 : 0, label)
          assert.ok(await overflow(page) <= 0, `${label} overflows`)
          const community = await page.locator('[data-region="community"]').boundingBox()
          const main = await page.locator('[data-region]:not([data-region="identity"]):not([data-region="community"])')
            .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()))
          for (const box of main) {
            if (width >= 1200) assert.ok(community.x >= box.x + box.width, label)
            else assert.ok(community.y >= box.y + box.height, label)
          }
          if (!state.feed.items.length && !state.page.pin) await page.getByText('Start the conversation').first().waitFor()
          if (audited.has(`${data.scenario}/${name}`)) await accessible(page, label)
          // Looking at a page writes nothing.
          assert.deepEqual(writes(state), [], label)
        }
      }
    })
  }
  console.log(`Passed composition, widget order, both layouts, and accessibility checks over ${pages} page loads.`)
}

function credited(page) {
  const next = structuredClone(page)
  next.check_in.me = { credited: true, answered: next.check_in.mode === 'guided', answer_required: false }
  const field = next.check_in.widgets.participation_current
  if (field) for (const member of field.members) if (member.is_you) member.credited = true
  return next
}

const result = (state, answerPost = null) => ({
  period_date: state.page.check_in.period.date, credited: true, source: answerPost ? 'check_in_answer' : 'check_in',
  credited_at: state.page.server_now, answer: answerPost,
})

const postView = (state, args, extra = {}) => ({
  id: args.request_id, type: args.parent_id ? 'reply' : 'post', group_id: state.page.group.id,
  parent_id: args.parent_id ?? null, author_name: 'Member fixture', author_is_you: true,
  body: args.body?.trim(), prompt: null, period_date: null, goal_id: null, celebration: null,
  created_at: state.page.server_now, reactions: { encourage: { count: 0, mine: false } }, ...extra,
})

function store(state, post) {
  if (!post.parent_id) {
    if (!state.feed.items.some((item) => item.id === post.id)) state.feed.items.unshift({ ...post, replies: [] })
    return
  }
  const parent = state.feed.items.find((item) => item.id === post.parent_id)
  if (!parent.replies.some((reply) => reply.id === post.id)) parent.replies.push(post)
}

async function quickCheckIn() {
  const state = groupWorld(19, 'owner')
  let attempts = 0
  state.handlers.check_in = () => {
    attempts += 1
    if (attempts === 1) return lost
    const done = result(state)
    state.page = credited(state.page)
    return done
  }
  await using(state, { viewport: { width: 360, height: 740 } }, async (page) => {
    await openGroup(page, state)
    const button = page.getByRole('button', { name: /^Check in/ })
    await button.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('alert').filter({ hasText: 'trying again is safe' }).waitFor()
    // A retry after a reload is still the same request.
    await page.reload()
    await button.focus()
    await page.keyboard.press('Enter')
    const heading = page.getByRole('heading', { name: 'Counted for today' })
    await heading.waitFor()
    await page.waitForFunction(() => document.activeElement?.textContent === 'Counted for today')
    const [first, second] = called(state, 'check_in')
    assert.equal(second.args.request_id, first.args.request_id)
    assert.equal(second.args.expected_period_date, first.args.expected_period_date)
    assert.equal(await page.locator('#check-in svg[data-grew]').count(), 1)
    await accessible(page, 'after a quick check-in')
    // Growth is shown when it happens, not again on reload.
    await page.reload()
    await heading.waitFor()
    assert.equal(await page.locator('svg[data-grew]').count(), 0)
    assert.equal(called(state, 'check_in').length, 2)
  })
  console.log('Passed quick check-in by keyboard, a safe retry across a reload, and growth that does not replay.')

  const calm = groupWorld(19, 'owner')
  calm.handlers.check_in = () => {
    const done = result(calm)
    calm.page = credited(calm.page)
    return done
  }
  await using(calm, { reducedMotion: 'reduce' }, async (page) => {
    await openGroup(page, calm)
    await page.getByRole('button', { name: /^Check in/ }).click()
    await page.getByRole('heading', { name: 'Counted for today' }).waitFor()
    const durations = await page.locator('#check-in svg[data-grew] path').evaluateAll(
      (paths) => paths.map((path) => parseFloat(getComputedStyle(path).animationDuration)))
    assert.ok(durations.every((seconds) => seconds <= 0.001), String(durations))
  })
  console.log('Passed reduced motion: the result appears without the growth animation.')
}

async function guidedCheckIn() {
  const state = groupWorld(2, 'loggedOnly')
  const text = 'Wrote a page before breakfast.'
  const question = 'What helped most today?'
  state.handlers.check_in = (args) => {
    if (args.expected_question !== question) {
      state.page.check_in.question = question
      return refused(409, 'PT409', 'question_changed')
    }
    const post = postView(state, { ...args, body: args.answer, parent_id: null },
      { type: 'check_in_answer', prompt: question, period_date: args.expected_period_date })
    const done = result(state, post)
    store(state, post)
    state.page = credited(state.page)
    return done
  }
  await using(state, {}, async (page) => {
    await openGroup(page, state)
    const field = page.getByLabel('Your answer')
    await enter(field, text)
    await page.reload()
    assert.equal(await field.inputValue(), text)
    await page.getByRole('button', { name: 'Post and check in' }).click()
    await page.getByRole('alert').filter({ hasText: 'question changed' }).first().waitFor()
    await page.locator('#check-in-question').getByText(question).waitFor()
    assert.equal(await field.inputValue(), text)
    await page.getByRole('button', { name: 'Post and check in' }).click()
    await page.getByRole('heading', { name: 'Counted for today' }).waitFor()
    const community = page.locator('#community')
    await community.getByText(text).waitFor()
    assert.equal(await community.getByText(text).count(), 1)
    assert.equal(await field.count(), 0)
    await page.getByRole('button', { name: 'See your answer' }).click()
    await accessible(page, 'after a guided answer')
  })
  console.log('Passed a guided answer across a reload and a changed question, published once.')

  const dropped = groupWorld(2, 'loggedOnly')
  dropped.handlers.check_in = (args) => {
    // Saved, but the response never arrives.
    store(dropped, postView(dropped, { ...args, body: args.answer, parent_id: null },
      { type: 'check_in_answer', prompt: args.expected_question, period_date: args.expected_period_date }))
    dropped.page = credited(dropped.page)
    return lost
  }
  await using(dropped, {}, async (page) => {
    await openGroup(page, dropped)
    await enter(page.getByLabel('Your answer'), text)
    await page.getByRole('button', { name: 'Post and check in' }).click()
    await page.getByRole('heading', { name: 'Counted for today' }).waitFor()
    await page.locator('#community').getByText(text).waitFor()
    await page.waitForTimeout(300)
    assert.equal(await page.getByText('Not sent').count(), 0)
    assert.equal(await page.getByRole('alert').filter({ hasText: 'could not confirm' }).count(), 0)
    assert.equal(called(dropped, 'check_in').length, 1)
  })
  console.log('Passed a guided answer whose response was lost: recognized as sent, not repeated.')
}

async function prayerBoard() {
  const state = groupWorld(19, 'owner')
  const group = state.page.group
  let saved
  let dropResponse = true
  let dropUpdate = true
  let withdrawn = false
  state.handlers.get_group_prayer_requests = () => saved && !withdrawn ? [saved] : []
  state.handlers.post_group_prayer_request = ({ target_group_id, request_id, request_body }) => {
    assert.equal(target_group_id, group.id)
    if (saved) {
      assert.equal(request_id, saved.id)
      return saved
    }
    saved = { id: request_id, body: request_body, author_name: 'Member fixture', created_at: state.page.server_now,
      prayer_count: 0, prayed: false, mine: true, answered_at: null, updates: [] }
    return lost
  }
  state.handlers.set_group_prayer_response = ({ target_request_id, active }) => {
    assert.equal(target_request_id, saved.id)
    saved.prayed = active
    saved.prayer_count = Number(active)
    if (dropResponse) {
      dropResponse = false
      return lost
    }
    return { prayed: saved.prayed, prayer_count: saved.prayer_count }
  }
  state.handlers.post_group_prayer_update = ({ target_request_id, update_id, update_body }) => {
    assert.equal(target_request_id, saved.id)
    if (!dropUpdate) {
      assert.equal(update_id, saved.updates[0].id)
      return saved.updates[0]
    }
    saved.updates.push({ id: update_id, body: update_body, created_at: saved.created_at })
    dropUpdate = false
    return lost
  }
  state.handlers.set_group_prayer_answered = ({ target_request_id, answered }) => {
    assert.equal(target_request_id, saved.id)
    saved.answered_at = answered ? saved.created_at : null
    return { answered_at: saved.answered_at }
  }
  state.handlers.withdraw_group_prayer_request = ({ target_request_id }) => {
    assert.equal(target_request_id, saved.id)
    if (withdrawn) return true
    withdrawn = true
    return lost
  }
  const body = 'Please pray for my interview.'
  const update = 'The interview went well.'
  await using(state, { viewport: { width: 360, height: 740 } }, async (page) => {
    await openGroup(page, state)
    await page.getByRole('button', { name: 'Prayer board' }).click()
    const board = page.getByRole('region', { name: 'Prayer board' })
    await board.getByText(`Members of ${group.name} can read your request and see your name.`).waitFor()
    const text = board.getByRole('textbox', { name: 'Prayer request' })
    await text.fill(body)
    await board.getByRole('button', { name: 'Share request' }).click()
    await board.getByRole('alert').filter({ hasText: 'trying again is safe' }).waitFor()
    assert.equal(await text.inputValue(), body)
    await board.getByRole('button', { name: 'Share request' }).click()
    await board.getByText('Prayer request shared.').waitFor()
    await board.getByRole('list').getByText(body).waitFor()
    assert.equal(await text.inputValue(), '')
    const prayed = board.getByRole('button', { name: 'I prayed' })
    await prayed.click()
    await board.getByRole('alert').filter({ hasText: 'Could not confirm your response' }).waitFor()
    assert.equal(await prayed.getAttribute('aria-pressed'), 'false')
    await prayed.click()
    await board.getByText('1 prayer', { exact: true }).waitFor()
    assert.equal(await prayed.getAttribute('aria-pressed'), 'true')
    await page.reload()
    await page.getByRole('button', { name: 'Prayer board' }).click()
    await board.getByRole('list').getByText(body).waitFor()
    await board.getByText('1 prayer', { exact: true }).waitFor()
    assert.equal(await prayed.getAttribute('aria-pressed'), 'true')
    await prayed.click()
    await board.getByText('0 prayers', { exact: true }).waitFor()
    assert.equal(await prayed.getAttribute('aria-pressed'), 'false')
    await board.getByRole('button', { name: 'Add update' }).click()
    const updateField = board.getByRole('textbox', { name: 'Prayer update' })
    await updateField.fill(update)
    await board.getByRole('button', { name: 'Share update' }).click()
    await board.getByRole('alert').filter({ hasText: 'trying again is safe' }).waitFor()
    assert.equal(await updateField.inputValue(), update)
    await board.getByRole('button', { name: 'Share update' }).click()
    await board.getByText('Update shared.', { exact: true }).waitFor()
    await board.getByRole('button', { name: 'Mark answered' }).click()
    await board.getByText('Answered', { exact: true }).waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Prayer board' }).click()
    await board.getByText('Answered', { exact: true }).waitFor()
    await board.getByText(update, { exact: true }).waitFor()
    await board.getByRole('button', { name: 'Reopen request' }).click()
    await board.getByText('Answered', { exact: true }).waitFor({ state: 'detached' })
    assert.equal(await board.getByText(update, { exact: true }).count(), 1)
    await accessible(page, 'Prayer board at phone width')
    const withdraw = board.getByRole('button', { name: 'Withdraw request' })
    const confirmation = page.getByRole('dialog', { name: 'Withdraw prayer request?' })
    await withdraw.click()
    await accessible(page, 'Prayer withdrawal confirmation at phone width')
    await confirmation.getByRole('button', { name: 'Cancel' }).click()
    await confirmation.waitFor({ state: 'detached' })
    assert.equal(called(state, 'withdraw_group_prayer_request').length, 0)
    await withdraw.click()
    await confirmation.getByRole('button', { name: 'Withdraw', exact: true }).click()
    await confirmation.getByRole('alert').getByText('Could not confirm withdrawal. Try again.').waitFor()
    await confirmation.getByRole('button', { name: 'Withdraw', exact: true }).click()
    await board.getByText('Prayer request withdrawn.', { exact: true }).waitFor()
    await board.getByText('No prayer requests yet.', { exact: true }).waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Prayer board' }).click()
    await board.getByText('No prayer requests yet.', { exact: true }).waitFor()
    assert.equal(called(state, 'post_group_prayer_request').length, 2)
    assert.deepEqual(called(state, 'set_group_prayer_response').map(call => call.args.active), [true, true, false])
    assert.deepEqual(called(state, 'set_group_prayer_answered').map(call => call.args.answered), [true, false])
    assert.equal(called(state, 'post_group_prayer_update').length, 2)
    assert.equal(called(state, 'withdraw_group_prayer_request').length, 2)
  })
  console.log('Passed prayer sharing, retry, responses, author updates, answered status, reopening, and withdrawal.')
}

async function community() {
  const pinned = groupWorld(1, 'reactor')
  const thread = structuredClone(pinned.feed.items[0])
  const newest = { ...thread, id: 'ee000000-0000-4000-8000-000000005099',
    body: 'A newer conversation', created_at: new Date(Date.parse(thread.created_at) + 60000).toISOString(), replies: [] }
  const cursor = { id: newest.id, created_at: newest.created_at }
  pinned.page.pin = { post: thread, local_date: pinned.page.today, expires_at: pinned.page.check_in.period.closes_at }
  pinned.handlers.get_community_feed = ({ before_id }) => before_id === cursor.id
    ? { items: [thread], next_cursor: null }
    : { items: [newest], next_cursor: cursor }
  await using(pinned, {}, async (page) => {
    await openGroup(page, pinned)
    const discussion = page.getByRole('region', { name: 'Today’s discussion' })
    await discussion.getByText(thread.replies[0].body, { exact: true }).waitFor()
    const reply = { ...thread.replies[0], id: 'ee000000-0000-4000-8000-000000005098', body: 'A reply since the last visit.' }
    thread.replies.push(reply)
    const newCount = ++thread.reactions.encourage.count
    await page.getByRole('region', { name: 'Community', exact: true }).getByRole('button', { name: 'Refresh' }).click()
    await discussion.getByText(reply.body, { exact: true }).waitFor()
    assert.equal(await discussion.getByRole('button', { name: /^Encourage/ }).first().getAttribute('aria-label'), `Encourage, ${newCount}`)
  })
  console.log('Passed refreshing replies and encouragement on a pinned discussion beyond the first page.')

  const state = groupWorld(1, 'reactor')
  let posts = 0
  state.handlers.create_post = (args) => {
    posts += 1
    if (posts === 1) return lost
    const post = postView(state, args)
    store(state, post)
    state.page = credited(state.page)
    return post
  }
  state.handlers.set_reaction = () => lost
  await using(state, {}, async (page) => {
    await openGroup(page, state)
    const composer = page.getByRole('form', { name: 'Share with your group' })
    const field = composer.getByRole('textbox')
    const text = 'Finished the plan early.'
    await enter(field, text)
    await composer.getByRole('button', { name: 'Post' }).click()
    await composer.getByRole('alert').waitFor()
    assert.equal(await field.inputValue(), text)
    await composer.getByRole('button', { name: 'Post' }).click()
    await composer.getByText('Posted. Counted as your check-in.').waitFor()
    await page.getByRole('heading', { name: 'Counted for today' }).waitFor()
    const [first, second] = called(state, 'create_post')
    assert.equal(second.args.request_id, first.args.request_id)
    assert.equal(await page.locator('#community article').getByText(text).count(), 1)
    assert.equal(await field.inputValue(), '')
    assert.ok(await field.evaluate((node) => node === document.activeElement))

    const post = page.getByRole('article').filter({ hasText: text })
    const encourage = post.getByRole('button', { name: /^Encourage/ })
    await encourage.click()
    await post.getByText('That encouragement was not saved. Try again.').waitFor()
    assert.equal(await encourage.getAttribute('aria-pressed'), 'false')
    assert.equal(await encourage.getAttribute('aria-label'), 'Encourage, 0')

    await post.getByRole('button', { name: /^Reply/ }).click()
    const reply = post.getByRole('form', { name: /^Reply to/ })
    await enter(reply.getByRole('textbox'), 'And rested after.')
    await reply.getByRole('button', { name: 'Send reply' }).click()
    await post.getByRole('article').getByText('And rested after.').waitFor()
    await accessible(page, 'after posting and replying')
  })
  console.log('Passed posting with a safe retry, check-in credit, reaction rollback, and replying.')

  const offline = groupWorld(1, 'reactor')
  let down = false
  const before = offline.feed
  offline.handlers.create_post = (args) => {
    store(offline, postView(offline, args))
    down = true
    return lost
  }
  offline.handlers.get_community_feed = () => down ? lost : before
  await using(offline, {}, async (page) => {
    await openGroup(page, offline)
    const composer = page.getByRole('form', { name: 'Share with your group' })
    const field = composer.getByRole('textbox')
    await enter(field, 'First version.')
    await composer.getByRole('button', { name: 'Post' }).click()
    await composer.getByRole('alert').waitFor()
    await enter(field, 'First version, reworded.')
    // Still offline: nothing new is sent while the first cannot be checked.
    await composer.getByRole('button', { name: 'Post' }).click()
    await composer.getByRole('alert').waitFor()
    assert.equal(called(offline, 'create_post').length, 1)
    down = false
    await composer.getByRole('button', { name: 'Post' }).click()
    await composer.getByText(/Your earlier version was posted/).waitFor()
    assert.equal(await field.inputValue(), 'First version, reworded.')
    assert.equal(called(offline, 'create_post').length, 1)
  })
  console.log('Passed an unconfirmed post that was edited: the earlier copy is found before sending again.')
}

async function periods() {
  const offDay = groupWorld(8, 'offDay')
  const nextDay = scenario(8).pages.nextDay
  await using(offDay, { clock: true }, async (page) => {
    await openGroup(page, offDay)
    await page.getByText('Next check-in tomorrow.').waitFor()
    const loads = called(offDay, 'get_group_page').length
    await page.clock.runFor('03:00:00')
    assert.equal(called(offDay, 'get_group_page').length, loads)
    offDay.page = nextDay
    await page.clock.runFor('01:00:02')
    await page.getByRole('button', { name: /^Check in/ }).waitFor()
  })
  console.log('Passed an unscheduled day turning into the next expected period.')

  const pinned = groupWorld(22, 'beforeMidnight', { feed: scenario(22).feeds.member })
  const after = scenario(22).pages.afterMidnight
  const body = pinned.page.pin.post.body
  await using(pinned, { clock: true }, async (page) => {
    await openGroup(page, pinned)
    const block = page.getByRole('region', { name: 'Today’s discussion' })
    await block.getByText(body).waitFor()
    const field = page.getByRole('form', { name: 'Share with your group' }).getByRole('textbox')
    await field.fill('Still typing at midnight')
    pinned.page = after
    await page.clock.runFor('00:01:02')
    await block.waitFor({ state: 'detached' })
    await page.locator('#community article').getByText(body).waitFor()
    assert.equal(await field.inputValue(), 'Still typing at midnight')
  })
  console.log('Passed a pin leaving at midnight while the post and typed text stay.')

  const chicago = groupWorld(16, 'changeDay')
  await using(chicago, { timezoneId: 'Asia/Tokyo' }, async (page) => {
    await openGroup(page, chicago)
    await page.getByText('Sunday, March 14 in the group’s time zone (America/Chicago)').waitFor()
  })
  console.log('Passed a Chicago group seen from another time zone.')
}

async function historyAndCreation() {
  const state = groupWorld(8, 'nextDay', { history: scenario(8).checkInHistories.member })
  await using(state, { viewport: { width: 360, height: 740 } }, async (page) => {
    await openGroup(page, state)
    await page.getByRole('link', { name: 'Check-in history' }).click()
    const calendar = page.getByRole('group', { name: 'Check-in calendar' })
    await calendar.waitFor()
    await calendar.getByRole('button').first().click()
    await page.getByRole('status').filter({ hasText: /Group:|No check-in expected/ }).waitFor()
    await page.getByText('Show as table').click()
    await page.getByRole('table', { name: 'Check-in periods' }).waitFor()
    assert.ok(await overflow(page) <= 0)
    await accessible(page, 'check-in history')
  })
  console.log('Passed check-in history with its calendar and table.')

  const data = scenario(19)
  const created = world({ groups: [] })
  let attempts = 0
  created.handlers.create_group_with_config = (args) => {
    attempts += 1
    if (attempts === 1) return lost
    created.page = { ...data.pages.owner, group: { ...data.pages.owner.group, id: args.group_id } }
    created.groups = null
    return { ...data.created, group_id: args.group_id }
  }
  await using(created, {}, async (page) => {
    await page.goto(app)
    await page.getByRole('link', { name: 'Create a group' }).click()
    await enter(page.getByLabel(/Group name/), 'Just a name')
    // The preview is the real page, and touching nothing in it writes anything.
    await page.getByRole('region', { name: 'Preview' }).getByText('Just a name').first().waitFor()
    await accessible(page, 'studio')
    assert.deepEqual(writes(created), [])
    await page.getByRole('button', { name: 'Create group', exact: true }).click()
    await page.getByRole('alert').filter({ hasText: 'could not confirm' }).waitFor()
    // The draft and its id survive a reload, so trying again creates once.
    await page.reload()
    await page.getByRole('button', { name: 'Create group', exact: true }).click()
    await page.getByRole('dialog').getByText(/Just a name is ready/).waitFor()
    const [first, second] = called(created, 'create_group_with_config')
    assert.equal(second.args.group_id, first.args.group_id)
    assert.deepEqual(second.args.config, {
      name: 'Just a name', description: '', icon_key: 'sprout', banner_key: 'default', banner_focus_y: 50,
      time_zone: 'America/Chicago', personal_goals_allowed: false,
      check_in: { schedule: 'daily', mode: 'quick', group_threshold: 100, widgets: ['participation_current'] },
    })
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await page.getByRole('heading', { name: 'Today’s participation' }).waitFor()
  })
  console.log('Passed creating a group from a name, with a read-only preview and a safe retry.')

  const phone = world({ groups: [] })
  await using(phone, { viewport: { width: 360, height: 740 } }, async (page) => {
    await page.goto(`${app}groups/new`)
    await enter(page.getByLabel(/Group name/), 'Choices')
    // Tiles are radios: the arrow keys move between them and reveal what applies.
    await page.getByRole('radio', { name: /^One tap/ }).focus()
    await page.keyboard.press('ArrowRight')
    await page.getByRole('textbox', { name: 'Question' }).waitFor()
    await page.getByRole('radio', { name: /^Selected days/ }).check()
    await page.getByRole('button', { name: 'Create group', exact: true }).click()
    await page.getByText('Choose at least one day.').first().waitFor()
    await page.getByRole('button', { name: 'Add goal', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Add a goal' })
    await dialog.getByRole('textbox', { name: /Goal name/ }).fill('Pages')
    await dialog.getByRole('radio', { name: /^Build up a total/ }).check()
    await dialog.getByRole('textbox', { name: /^Unit/ }).fill('pages')
    await dialog.getByRole('textbox', { name: /^Target/ }).fill('20')
    assert.ok(await overflow(page) <= 0)
    await accessible(page, 'goal editor')
    await dialog.getByRole('button', { name: 'Preview' }).click()
    await dialog.getByRole('region', { name: 'Preview' }).getByText('Pages', { exact: true }).waitFor()
    await dialog.getByRole('button', { name: 'Add to group' }).click()
    await page.getByRole('button', { name: 'Edit Pages' }).waitFor()
    assert.ok(await overflow(page) <= 0)
    assert.deepEqual(writes(phone), [])
  })
  console.log('Passed choosing by keyboard, field problems, and adding a goal before the group exists.')

  const removed = groupWorld(1, 'reactor')
  removed.handlers.get_group_page = () => refused(403, '42501', null)
  removed.handlers.get_community_feed = () => refused(403, '42501', null)
  await using(removed, {}, async (page) => {
    await page.goto(groupUrl(removed))
    await page.getByRole('heading', { name: 'Group not found' }).waitFor()
  })
  console.log('Passed the not-a-member page.')
}

try {
  process.env.VITE_SUPABASE_URL = mockOrigin
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'fixture-publishable-key'
  await build({ root, logLevel: 'error', build: { outDir: output, emptyOutDir: false, chunkSizeWarningLimit: 2000 } })
  server = await preview({ root, build: { outDir: output }, preview: { host: '127.0.0.1', port: 0 } })
  origin = 'http://127.0.0.1:' + server.httpServer.address().port
  app = origin + base
  browser = await chromium.launch({ executablePath: process.env.DAILY_BREAD_TEST_BROWSER_PATH || undefined })
  await todayRoutine()
  await signInAndAccountFlows()
  await composition()
  await quickCheckIn()
  await guidedCheckIn()
  await prayerBoard()
  await community()
  await periods()
  await historyAndCreation()
  await goalTests({ using, world, groupWorld, scenario, openGroup, groupUrl, accessible, overflow, called, writes, refused, lost })
  console.log('Passed the mocked browser tests.')
} catch (error) {
  console.error(error.stack ?? error.message)
  process.exitCode = 1
} finally {
  await browser?.close()
  if (server) await new Promise((resolve) => server.httpServer.close(resolve))
  if (relative(temporaryRoot, output).startsWith('daily-bread-browser-')) {
    await rm(output, { recursive: true, force: true })
  }
}
