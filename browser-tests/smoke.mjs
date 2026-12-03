import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const temporaryRoot = tmpdir()
const output = await mkdtemp(join(temporaryRoot, 'daily-bread-browser-'))
const mockOrigin = 'https://daily-bread-fixture.invalid'
const base = '/Daily-Bread/'
const userId = '11000000-0000-4000-a000-000000000001'
const ownerId = '11000000-0000-4000-a000-000000000002'
const groupId = '22000000-0000-4000-a000-000000000001'
const groupName = 'Morning readers'
const question = 'What encouraged you this week?'
const invite = '1'.repeat(64)
const account = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'member@example.invalid',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [] }
const group = { id: groupId, name: groupName, created_by: ownerId, created_at: '2026-11-05T00:00:00Z' }

function authSession() {
  const now = Math.floor(Date.now() / 1000)
  const encode = (part) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const accessToken = [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ sub: userId, role: account.role, iat: now, exp: now + 3600 }),
    encode('fixture'),
  ].join('.')
  return { access_token: accessToken, refresh_token: 'fixture-refresh', expires_in: 3600,
    expires_at: now + 3600, token_type: 'bearer', user: account }
}

async function useFixture(context, appOrigin, {
  joined = true, owner = false, weekly = false, history = [], legacyHistory = false, additionalGroups = [],
  failProgressOnce = false, failSupportOnce = false, memberRemoval = false,
  failExportOnce = false, expireExportMembership = false,
  todayRoutine = false, scriptureChallenge = false,
} = {}) {
  const requests = { joins: 0, posts: 0, weeklyPosts: 0, removals: 0 }
  const fixtureGroup = { ...group, created_by: owner ? userId : ownerId }
  const joinedAt = '2026-11-05T14:20:00.123456+00:00'
  const memberId = '11000000-0000-4000-a000-000000000003'
  let memberJoinedAt = joinedAt
  let hasMember = true
  const period = { opens_at: '2026-11-30T00:00:00Z', closes_at: '2026-12-07T00:00:00Z', time_zone: 'UTC' }
  let view = {
    can_manage: owner, state: weekly ? 'open' : 'unscheduled', time_zone: weekly ? 'UTC' : null,
    revision: weekly ? 1 : null, next_opens_at: null, pauses_at: null,
    period: weekly ? period : null, prompt: question, my_check_in_id: null,
  }
  const posts = [...history]
  let olderRequests = 0
  let progressRequests = 0
  let supportRequests = 0
  let exportOlderRequests = 0
  let exportMembershipChecks = 0
  let routineDay = '2026-12-02'
  const routineDays = new Map([['2026-12-01', ['read']]])
  let routineWriteFailed = false
  let challengeJoinedOn = null
  let challengeWriteFailed = false
  function challengeSnapshot() {
    const completedDays = challengeJoinedOn ? [...routineDays.entries()].filter(([day, habits]) =>
      day >= challengeJoinedOn && day <= routineDay && habits.includes('read')).length : 0
    return { joined_on: challengeJoinedOn, completed_days: completedDays }
  }
  function routineSnapshot() {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(routineDay)
      date.setUTCDate(date.getUTCDate() - 6 + index)
      const day = date.toISOString().slice(0, 10)
      return { day, habits: routineDays.get(day) ?? [] }
    })
    const next = new Date(routineDay + 'T06:00:00Z')
    next.setUTCDate(next.getUTCDate() + 1)
    return { day: routineDay, time_zone: 'America/Chicago', days, checked_in_today: routineDay === '2026-12-02',
      server_now: routineDay + 'T18:00:00Z', next_day_at: next.toISOString() }
  }
  const errors = []
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === appOrigin) return route.continue()
    if (url.origin !== mockOrigin) {
      errors.push('Unexpected request to ' + url.hostname)
      return route.abort()
    }


    const cors = {
      'access-control-allow-origin': appOrigin,
      'access-control-allow-headers': route.request().headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
      'access-control-expose-headers': 'Content-Range',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    let data
    const endpoint = url.pathname.split('/').at(-1)
    switch (endpoint) {
      case 'token':
        data = authSession()
        break
      case 'user':
        data = account
        break
      case 'logout':
        return route.fulfill({ status: 204, headers: cors })
      case 'profiles':
        assert.equal(url.searchParams.get('id'), 'eq.' + userId)
        data = { display_name: 'Fixture member' }
        break
      case 'get_today_routine':
        if (!todayRoutine) return route.fulfill({ status: 404, headers: cors, json: { code: 'PGRST202' } })
        assert.equal(route.request().postDataJSON().time_zone_hint, 'America/Chicago')
        data = routineSnapshot()
        break
      case 'set_today_habit': {
        assert.ok(todayRoutine)
        const change = route.request().postDataJSON()
        assert.equal(change.expected_day, routineDay)
        if (!routineWriteFailed) {
          routineWriteFailed = true
          return route.fulfill({ status: 500, headers: cors, json: { code: 'XX000', message: 'Fixture write failed' } })
        }
        if (change.habit_key === 'reflect' && routineDay === '2026-12-02') {
          routineDay = '2026-12-03'
          return route.fulfill({ status: 409, headers: cors, json: { code: 'PT409', details: 'routine_day_changed' } })
        }
        const habits = new Set(routineDays.get(routineDay) ?? [])
        if (change.is_completed) habits.add(change.habit_key)
        else habits.delete(change.habit_key)
        routineDays.set(routineDay, [...habits])
        data = routineSnapshot()
        break
      }
      case 'get_scripture_challenge':
        if (!scriptureChallenge) return route.fulfill({ status: 404, headers: cors, json: { code: 'PGRST202' } })
        data = challengeSnapshot()
        break
      case 'set_scripture_challenge': {
        assert.ok(scriptureChallenge)
        const change = route.request().postDataJSON()
        assert.equal(change.expected_day, routineDay)
        if (!challengeWriteFailed) {
          challengeWriteFailed = true
          return route.fulfill({ status: 500, headers: cors, json: { code: 'XX000', message: 'Fixture enrollment failed' } })
        }
        challengeJoinedOn = change.joined ? (challengeJoinedOn ?? routineDay) : null
        data = challengeSnapshot()
        break
      }
      case 'groups': {
        const groups = joined ? [fixtureGroup, ...additionalGroups] : additionalGroups
        const selectedId = url.searchParams.get('id')
        data = url.searchParams.get('select') === 'check_in_prompt'
          ? { check_in_prompt: question }
          : selectedId ? groups.filter((item) => 'eq.' + item.id === selectedId) : groups
        break
      }
      case 'group_check_in_history':
      case 'check_ins': {
        if (url.searchParams.get('select') === 'weekly_opens_at,weekly_time_zone') {
          assert.equal(url.searchParams.get('group_id'), 'eq.' + groupId)
          assert.equal(url.searchParams.get('user_id'), 'eq.' + userId)
          assert.equal(url.searchParams.get('weekly_opens_at'), 'not.is.null')
          assert.equal(url.searchParams.get('order'), 'weekly_opens_at.desc')
          assert.equal(url.searchParams.get('limit'), '4')
          assert.match(route.request().headers().prefer, /count=exact/)
          progressRequests += 1
          if (failProgressOnce && progressRequests === 1) {
            return route.fulfill({ status: 500, headers: cors, json: { code: 'XX000', message: 'Fixture query failed' } })
          }
          const completed = posts.filter((post) => post.group_id === groupId && post.user_id === userId && post.weekly_period)
            .map((post) => ({ weekly_opens_at: post.weekly_period.opens_at, weekly_time_zone: post.weekly_period.time_zone }))
            .sort((first, second) => Date.parse(second.weekly_opens_at) - Date.parse(first.weekly_opens_at))
          const recent = completed.slice(0, 4)
          return route.fulfill({ json: recent, headers: {
            ...cors,
            'content-range': recent.length ? '0-' + (recent.length - 1) + '/' + completed.length : '*/0',
          } })
        }
        if (endpoint === 'group_check_in_history' && legacyHistory) {
          return route.fulfill({ status: 404, headers: cors, json: { code: 'PGRST205' } })
        }
        const limit = url.searchParams.get('limit')
        if (!limit) {
          data = posts
          break
        }
        assert.equal(url.searchParams.get('group_id'), 'eq.' + groupId)
        assert.equal(url.searchParams.get('order'), 'created_at.desc,id.desc')
        const authorFilter = url.searchParams.get('user_id')
        const statusFilter = url.searchParams.get('status')
        const exporting = limit === '101'
        if (exporting) {
          assert.equal(authorFilter, 'eq.' + userId)
          assert.equal(statusFilter, null)
        } else {
          assert.equal(limit, '21')
        }
        if (authorFilter !== null) assert.equal(authorFilter, 'eq.' + userId)
        if (statusFilter !== null) {
          assert.equal(statusFilter, 'eq.needs_support')
          supportRequests += 1
          if (failSupportOnce && supportRequests === 1) {
            return route.fulfill({ status: 500, headers: cors, json: { code: 'XX000', message: 'Fixture query failed' } })
          }
        }
        const matchingPosts = posts.filter((post) =>
          (!authorFilter || post.user_id === userId) && (!statusFilter || post.status === 'needs_support'))
        const filter = url.searchParams.get('or')
        if (filter) {
          const cursor = filter.match(/^\(created_at\.lt\."([^"]+)",and\(created_at\.eq\."\1",id\.lt\."([^"]+)"\)\)$/)
          assert.ok(cursor, 'Expected a timestamp and ID cursor')
          assert.ok(matchingPosts.some((post) => post.id === cursor[2] && post.created_at === cursor[1]))
          if (exporting) exportOlderRequests += 1
          else olderRequests += 1
          if (exporting ? failExportOnce && exportOlderRequests === 1 : olderRequests === 1) {
            return route.fulfill({ status: 500, headers: cors, json: { code: 'XX000', message: 'Fixture query failed' } })
          }
          data = matchingPosts.filter((post) => post.created_at < cursor[1]
            || (post.created_at === cursor[1] && post.id < cursor[2])).slice(0, Number(limit))
        } else {
          data = matchingPosts.slice(0, Number(limit))
        }
        break
      }
      case 'rename_group': {
        const rename = route.request().postDataJSON()
        assert.ok(owner)
        assert.equal(rename.expected_name, fixtureGroup.name)
        fixtureGroup.name = rename.new_name
        data = fixtureGroup.name
        break
      }
      case 'group_members':
        if (url.searchParams.get('select') === 'group_id') {
          assert.equal(url.searchParams.get('group_id'), 'eq.' + groupId)
          assert.equal(url.searchParams.get('user_id'), 'eq.' + userId)
          exportMembershipChecks += 1
          data = joined && (!expireExportMembership || exportMembershipChecks === 1) ? [{ group_id: groupId }] : []
        } else {
          data = joined ? [{ joined_at: joinedAt }] : []
        }
        break
      case 'leave_group': {
        assert.equal(route.request().postDataJSON().expected_joined_at, joinedAt)
        data = joined
        joined = false
        break
      }
      case 'list_group_members_for_owner':
        assert.ok(owner)
        assert.equal(route.request().postDataJSON().target_group_id, groupId)
        if (!memberRemoval) return route.fulfill({ status: 404, headers: cors, json: { code: 'PGRST202' } })
        data = [{ display_name: 'Group owner', role: 'owner', is_you: true, member_id: null, joined_at: null }]
        if (hasMember) data.push({ display_name: 'Casey', role: 'member', is_you: false, member_id: memberId, joined_at: memberJoinedAt })
        break
      case 'remove_group_member':
        assert.ok(owner && memberRemoval)
        assert.deepEqual(route.request().postDataJSON(), {
          target_group_id: groupId, target_member_id: memberId, expected_joined_at: memberJoinedAt,
        })
        requests.removals += 1
        if (requests.removals === 1) {
          memberJoinedAt = '2026-11-05T14:20:00.123457+00:00'
          return route.fulfill({ status: 409, headers: cors, json: { code: 'PT409', details: 'group_membership_changed' } })
        }
        data = hasMember
        hasMember = false
        break
      case 'list_group_members':
        data = [
          { display_name: 'Group owner', role: 'owner', is_you: owner },
          { display_name: null, role: 'member', is_you: !owner },
        ]
        break
      case 'get_weekly_check_in':
        data = view
        break
      case 'set_weekly_check_in_schedule': {
        const action = route.request().postDataJSON().action
        assert.ok(owner)
        assert.ok(['enable', 'pause'].includes(action))
        view = action === 'enable'
          ? { ...view, state: 'scheduled', time_zone: 'UTC', revision: 1, next_opens_at: period.opens_at }
          : { ...view, state: 'paused', next_opens_at: null, revision: 2 }
        data = view
        break
      }
      case 'submit_weekly_check_in': {
        requests.weeklyPosts += 1
        const posted = route.request().postDataJSON()
        assert.equal(posted.expected_opens_at, period.opens_at)
        if (requests.weeklyPosts === 1) {
          view = { ...view, prompt: 'What helped you this week?' }
          return route.fulfill({
            status: 409,
            headers: cors,
            json: { code: 'PT409', details: 'weekly_prompt_changed', message: 'Question changed' },
          })
        }
        assert.equal(posted.expected_prompt, view.prompt)
        data = { id: posted.check_in_id, group_id: groupId, user_id: userId, author_name: 'Member fixture',
          status: posted.check_in_status, note: posted.check_in_note, prompt: view.prompt,
          created_at: new Date().toISOString(), weekly_period: period }
        posts.unshift(data)
        view = { ...view, state: 'submitted', my_check_in_id: posted.check_in_id }
        break
      }
      case 'preview_group_invite':
        data = { group_id: groupId, group_name: groupName, expires_at: '2099-12-31T00:00:00Z', already_member: joined }
        break
      case 'join_group_by_invite':
        requests.joins += 1
        joined = true
        data = { id: groupId }
        break
      case 'submit_check_in': {
        requests.posts += 1
        const posted = route.request().postDataJSON()
        assert.equal(posted.target_group_id, groupId)
        assert.equal(posted.expected_prompt, question)
        data = { id: posted.check_in_id, group_id: groupId, user_id: userId, author_name: 'Member fixture',
          status: posted.check_in_status, note: posted.check_in_note, prompt: question, created_at: new Date().toISOString() }
        posts.unshift(data)
        break
      }
      default:
        errors.push('Unexpected API endpoint ' + endpoint)
        return route.abort()
    }

    assert.ok(data !== undefined)
    return route.fulfill({ json: data, headers: {
      ...cors,
      'content-range': posts.length ? '0-' + (posts.length - 1) + '/' + posts.length : '*/0',
    } })
  })
  return { requests, errors }
}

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
  assert.equal(await email.inputValue(), account.email)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

async function assertHeadingVisible(page, headingId) {
  assert.equal(await page.locator('#' + headingId).evaluate((heading) => {
    const rect = heading.getBoundingClientRect()
    const header = document.getElementById('app-top-bar')
    const sections = document.querySelector('nav[aria-label="Group sections"]')
    const blocked = Math.max(header.getBoundingClientRect().bottom, sections.getBoundingClientRect().bottom)
    return rect.top >= blocked && rect.bottom <= innerHeight
  }), true, headingId + ' should be visible below the header and section shortcuts')
}

async function jumpToSection(page, label, headingId) {
  const sections = page.getByRole('navigation', { name: 'Group sections' })
  await sections.getByRole('button', { name: label, exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction((id) => document.activeElement?.id === id, headingId)
  await assertHeadingVisible(page, headingId)
}

async function assertShortcutBarCoversLabel(label) {
  const result = await label.evaluate((fieldLabel) => {
    const nav = document.querySelector('nav[aria-label="Group sections"]')
    const labelBox = fieldLabel.getBoundingClientRect()
    const navBox = nav.getBoundingClientRect()
    window.scrollBy(0, labelBox.top + labelBox.height / 2 - (navBox.top + navBox.height / 2))
    const field = fieldLabel.getBoundingClientRect()
    const bar = nav.getBoundingClientRect()
    const x = field.left + field.width / 2
    const y = field.top + field.height / 2
    return {
      overlaps: x >= bar.left && x < bar.right && y >= bar.top && y < bar.bottom,
      covered: nav.contains(document.elementFromPoint(x, y)),
    }
  })
  assert.equal(result.overlaps, true, 'The test must scroll the field label behind the shortcuts')
  assert.equal(result.covered, true, 'The shortcut bar should cover the field label while scrolling')
}

let server
let browser
try {
  process.env.VITE_SUPABASE_URL = mockOrigin
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'fixture-publishable-key'
  await build({ root, build: { outDir: output, emptyOutDir: false } })
  server = await preview({ root, build: { outDir: output }, preview: { host: '127.0.0.1', port: 0 } })
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const app = origin + base
  browser = await chromium.launch({ executablePath: process.env.DAILY_BREAD_TEST_BROWSER_PATH || undefined })

  const direct = await browser.newContext()
  try {
    const { errors } = await useFixture(direct, origin)
    const page = await direct.newPage()
    page.setDefaultTimeout(10000)
    const groupUrl = app + 'groups/' + groupId + '?ref=smoke'
    await page.goto(groupUrl)
    const forgot = page.getByRole('button', { name: 'Forgot password?' })
    await forgot.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Reset your password' }).waitFor()
    await page.waitForFunction(() => document.activeElement?.tagName === 'MAIN')
    await page.getByRole('button', { name: /sign in/i }).last().click()
    await signIn(page)
    try {
      await page.locator('#check-in-form').getByText(question).waitFor()
      assert.equal(page.url(), groupUrl)
    } catch (error) {
      console.error('Protected-route screen after sign-in:', new URL(page.url()).pathname, await page.locator('main').innerText())
      throw error
    }
    assert.deepEqual(errors, [])
    console.log('Passed return to the group after the password screen detour.')
  } finally {
    await direct.close()
  }

  const lazyContext = await browser.newContext()
  try {
    const { errors } = await useFixture(lazyContext, origin)
    const page = await lazyContext.newPage()
    page.setDefaultTimeout(10000)
    const scripts = []
    page.on('request', (request) => {
      if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname)
    })
    const requested = (name) => scripts.some((path) => path.includes('/assets/' + name + '-'))
    const workspaceLoad = Promise.withResolvers()
    await page.route('**/assets/SignedInApp-*.js', async (route) => {
      await workspaceLoad.promise
      await route.continue()
    }, { times: 1 })

    try {
      await page.goto(app)
      await page.getByRole('heading', { name: 'Sign in to Daily Bread' }).waitFor()
      assert.equal(requested('SignedInApp'), false)
      assert.equal(requested('GroupPage'), false)
      assert.equal(requested('AccountPage'), false)
      await signIn(page)
      await page.getByText('Opening Daily Bread…', { exact: true }).waitFor()
    } finally {
      workspaceLoad.resolve()
    }

    await page.getByRole('heading', { name: groupName, exact: true }).waitFor()
    assert.equal(requested('SignedInApp'), true)
    assert.equal(requested('GroupPage'), false)
    assert.equal(requested('AccountPage'), false)
    await page.waitForFunction(() => document.activeElement?.tagName === 'MAIN')
    const accountMenu = page.getByRole('button', { name: 'Account menu' })
    await accountMenu.click()
    await page.getByRole('menuitem', { name: 'Account', exact: true }).click()
    await page.getByLabel('Display name').waitFor()
    assert.equal(requested('AccountPage'), true)
    assert.equal(requested('GroupPage'), false)
    await page.goBack()
    await page.getByRole('heading', { name: groupName, exact: true }).waitFor()

    await page.route('**/assets/GroupPage-*.js', (route) => route.abort('failed'), { times: 1 })
    await page.getByRole('link', { name: /^Open group/ }).click()
    await page.getByText('Unable to load this page. Reload to try again.').waitFor()
    assert.equal(requested('GroupPage'), true)
    await accountMenu.waitFor()
    await page.getByRole('button', { name: 'Reload page' }).click()
    await page.locator('#check-in-form').getByText(question).waitFor()
    assert.equal(page.url(), app + 'groups/' + groupId)
    await accountMenu.click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await page.getByRole('heading', { name: 'Sign in to Daily Bread' }).waitFor()
    assert.deepEqual(errors, [])
    console.log('Passed on-demand page downloads, loading feedback, failed download recovery, and sign-out.')
  } finally {
    await lazyContext.close()
  }

  const routineContext = await browser.newContext({ viewport: { width: 320, height: 667 }, timezoneId: 'America/Chicago', locale: 'en-US' })
  try {
    const { errors } = await useFixture(routineContext, origin, { todayRoutine: true, scriptureChallenge: true })
    const page = await routineContext.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(app + 'today')
    await signIn(page)
    await page.getByText('0 of 3 complete').waitFor()
    assert.equal(page.url(), app + 'today')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    const history = page.getByRole('list', { name: 'Daily routine history' })
    assert.equal(await history.getByRole('listitem').count(), 7)
    await history.getByRole('listitem', { name: 'December 1, 2026, 1 of 3 complete' }).waitFor()
    await page.getByText('You checked in with a group today.').waitFor()

    const pray = page.getByRole('checkbox', { name: 'Prayed' })
    const read = page.getByRole('checkbox', { name: 'Read the Bible' })
    await pray.focus()
    await page.keyboard.press('Space')
    await page.getByText('Unable to confirm the change. Try again.').waitFor()
    assert.equal(await pray.isChecked(), false)
    await page.keyboard.press('Space')
    await page.getByText('1 of 3 complete', { exact: true }).waitFor()
    assert.equal(await pray.evaluate((input) => document.activeElement === input), true)
    await read.click()
    await page.getByText('2 of 3 complete', { exact: true }).waitFor()
    const challenge = page.getByRole('region', { name: 'Seven days of Scripture' })
    const joinChallenge = challenge.getByRole('button', { name: 'Join challenge' })
    await joinChallenge.click()
    await challenge.getByText('Unable to confirm the challenge change. Try again.').waitFor()
    await joinChallenge.click()
    await challenge.getByText('1 of 7 reading days', { exact: true }).waitFor()
    await page.waitForFunction(() => document.activeElement?.id === 'scripture-challenge-heading')

    await page.reload()
    await page.getByText('2 of 3 complete', { exact: true }).waitFor()
    assert.equal(await pray.isChecked(), true)
    assert.equal(await read.isChecked(), true)
    await challenge.getByText('1 of 7 reading days', { exact: true }).waitFor()
    await read.click()
    await challenge.getByText('0 of 7 reading days', { exact: true }).waitFor()
    await read.click()
    await challenge.getByText('1 of 7 reading days', { exact: true }).waitFor()
    await pray.click()
    await page.getByText('1 of 3 complete', { exact: true }).waitFor()

    await page.getByRole('checkbox', { name: 'Reflected' }).click()
    await page.getByText(/A new day started/).waitFor()
    await page.getByText('0 of 3 complete', { exact: true }).waitFor()
    await history.getByRole('listitem', { name: 'December 2, 2026, 1 of 3 complete' }).waitFor()
    await history.getByRole('listitem', { name: 'December 3, 2026, 0 of 3 complete' }).waitFor()
    await challenge.getByText('1 of 7 reading days', { exact: true }).waitFor()
    await challenge.getByRole('button', { name: 'Leave challenge' }).click()
    const confirmLeave = page.getByRole('dialog', { name: 'Leave this challenge?' })
    await confirmLeave.getByRole('button', { name: 'Cancel' }).click()
    await challenge.getByText('1 of 7 reading days', { exact: true }).waitFor()
    await challenge.getByRole('button', { name: 'Leave challenge' }).click()
    await confirmLeave.getByRole('button', { name: 'Leave challenge' }).click()
    await joinChallenge.waitFor()
    await history.getByRole('listitem', { name: 'December 2, 2026, 1 of 3 complete' }).waitFor()
    await joinChallenge.click()
    await challenge.getByText('0 of 7 reading days', { exact: true }).waitFor()
    assert.deepEqual(errors, [])
    console.log('Passed Today saves, reload and rollover, plus Scripture challenge join, progress, leave, and rejoin.')
  } finally {
    await routineContext.close()
  }

  const recovery = await browser.newContext()
  try {
    const { errors } = await useFixture(recovery, origin)
    const page = await recovery.newPage()
    page.setDefaultTimeout(10000)
    const session = authSession()
    const fragment = new URLSearchParams({
      type: 'recovery',
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: String(session.expires_at),
      expires_in: String(session.expires_in),
      token_type: session.token_type,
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
    assert.deepEqual(errors, [])
    console.log('Passed recovery callback, reload, and password update with fixtures.')
  } finally {
    await recovery.close()
  }

  const dashboardContext = await browser.newContext({ viewport: { width: 320, height: 667 } })
  try {
    const olderGroup = { ...group, id: '22000000-0000-4000-a000-000000000002', name: 'Evening Readers',
      created_at: '2026-11-04T00:00:00Z' }
    await dashboardContext.addInitScript((key) => localStorage.setItem(key, '1'),
      `daily-bread.pinned-group.${ownerId}.${olderGroup.id}`)
    const { errors } = await useFixture(dashboardContext, origin, { additionalGroups: [olderGroup] })
    const page = await dashboardContext.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(app)
    await signIn(page)
    const dashboard = page.getByRole('region', { name: 'My groups' })
    const headings = dashboard.getByRole('heading', { level: 2 })
    const search = dashboard.getByRole('searchbox', { name: 'Search groups' })
    const pin = dashboard.getByRole('button', { name: 'Pin Evening Readers' })
    await pin.waitFor()
    assert.equal(await pin.getAttribute('aria-pressed'), 'false', 'Pins belong to the signed-in account')
    assert.deepEqual(await headings.allTextContents(), [groupName, olderGroup.name])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)

    await search.fill('  eVeNiNG  ')
    await dashboard.getByRole('heading', { name: groupName, exact: true }).waitFor({ state: 'hidden' })
    assert.deepEqual(await headings.allTextContents(), [olderGroup.name])
    await search.fill('a group that does not exist')
    await dashboard.getByText('No groups match your search.').waitFor()
    await dashboard.getByRole('button', { name: 'Clear search' }).click()
    assert.equal(await search.evaluate((input) => document.activeElement === input), true)
    await dashboard.getByRole('heading', { name: groupName, exact: true }).waitFor()

    await pin.focus()
    await page.keyboard.press('Space')
    await dashboard.getByRole('button', { name: 'Pin Evening Readers', pressed: true }).waitFor()
    assert.deepEqual(await headings.allTextContents(), [olderGroup.name, groupName])
    assert.equal(await pin.evaluate((button) => document.activeElement === button), true)

    await page.getByRole('button', { name: 'Open navigation' }).click()
    const navigation = page.getByRole('navigation', { name: 'Main' })
    await navigation.getByRole('link', { name: olderGroup.name }).waitFor()
    assert.deepEqual(await navigation.getByRole('link').evaluateAll((links) => links.filter((link) => link.pathname.includes('/groups/'))
      .map((link) => link.pathname)),
      [base + 'groups/' + olderGroup.id, base + 'groups/' + groupId])
    await page.keyboard.press('Escape')
    assert.equal(new URL(page.url()).pathname, base)
    const reload = await page.reload()
    assert.equal(reload.status(), 200)
    await dashboard.getByRole('button', { name: 'Pin Evening Readers', pressed: true }).waitFor()
    assert.deepEqual(await headings.allTextContents(), [olderGroup.name, groupName])

    const anotherTab = await dashboardContext.newPage()
    await anotherTab.goto(app)
    const pinInOtherTab = anotherTab.getByRole('button', { name: 'Pin Evening Readers', pressed: true })
    await pinInOtherTab.focus()
    await anotherTab.keyboard.press('Space')
    await anotherTab.getByRole('button', { name: 'Pin Evening Readers', pressed: false }).waitFor()
    assert.equal(await anotherTab.getByRole('button', { name: 'Pin Evening Readers' })
      .evaluate((button) => document.activeElement === button), true)
    await dashboard.getByRole('button', { name: 'Pin Evening Readers', pressed: false }).waitFor()
    assert.deepEqual(await headings.allTextContents(), [groupName, olderGroup.name])
    assert.deepEqual(errors, [])
    console.log('Passed mobile group search, account-scoped pins, dashboard and drawer order, and cross-tab updates.')
  } finally {
    await dashboardContext.close()
  }

  const mobile = await browser.newContext({ viewport: { width: 320, height: 667 } })
  try {
    const { requests, errors } = await useFixture(mobile, origin, { joined: false })
    const page = await mobile.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(app + '#invite=' + invite)
    await page.getByText(/Sign in to review your group invitation/).waitFor()
    await page.reload()
    await page.getByText(/Sign in to review your group invitation/).waitFor()
    await signIn(page)
    await page.getByRole('button', { name: 'Join group', exact: true }).click()
    const form = page.locator('#check-in-form')
    await form.getByText(question).waitFor()
    assert.equal(page.url(), app + 'groups/' + groupId)
    assert.equal(requests.joins, 1)
    assert.equal(await page.getByRole('heading', { name: 'Group settings' }).count(), 0)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)

    const feed = page.getByRole('region', { name: 'Recent check-ins' })
    await feed.getByRole('combobox', { name: 'Show check-ins' }).selectOption('mine')
    await feed.getByText('No check-ins match this filter.').waitFor()
    await feed.getByRole('button', { name: 'Download my check-ins' }).click()
    await feed.getByText('You have no check-ins in this group to download.').waitFor()
    await form.getByRole('combobox').click()
    await page.getByRole('option', { name: 'On track' }).click()
    await enter(form.getByLabel('Your update'), 'Fixture browser smoke check-in')
    await form.getByRole('button', { name: 'Post check-in' }).click()
    await page.getByText('Check-in posted.').waitFor()
    await feed.getByText('Fixture browser smoke check-in', { exact: true }).waitFor()
    assert.equal(requests.posts, 1)

    await page.goto(app)
    await page.getByRole('link', { name: 'Check in', exact: true }).click()
    await page.waitForFunction(() => document.activeElement?.matches('#check-in-form [role="combobox"]'))
    await assertHeadingVisible(page, 'check-in-heading')
    assert.equal(await page.getByRole('navigation', { name: 'Group sections' })
      .getByRole('button', { name: 'Settings', exact: true }).count(), 0)
    await jumpToSection(page, 'History', 'feed-heading')
    await jumpToSection(page, 'Check in', 'check-in-heading')
    await jumpToSection(page, 'Members', 'group-members-heading')
    await page.setViewportSize({ width: 700, height: 340 })
    await jumpToSection(page, 'History', 'feed-heading')
    await page.setViewportSize({ width: 320, height: 667 })

    const roster = page.getByRole('region', { name: 'Members' })
    await roster.getByText('Group member (you)').waitFor()
    assert.equal(await roster.getByRole('button', { name: /^Remove/ }).count(), 0)
    await page.getByRole('button', { name: 'Leave group', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Leave this group' }).click()
    await page.getByRole('heading', { name: 'My groups' }).waitFor()
    await page.getByText(/Start a group and invite the people/).waitFor()
    assert.equal(await page.getByRole('heading', { name: groupName }).count(), 0)
    assert.deepEqual(errors, [])
    console.log('Passed mobile invite, member posting, section navigation, and leaving the group.')
  } finally {
    await mobile.close()
  }

  const exportContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  try {
    const history = Array.from({ length: 104 }, (_, index) => {
      const position = 104 - index
      const own = position !== 103 && position !== 2
      let note = own ? 'Personal export entry ' + position : 'Another member’s export entry'
      if (position === 104) note = '=1+1'
      if (position === 1) note = 'Oldest check-in with "quotes", commas,\nand a new line'
      return {
        id: '55000000-0000-4000-a000-' + String(position).padStart(12, '0'),
        group_id: groupId, user_id: own ? userId : ownerId, author_name: own ? 'Member fixture' : 'Group owner',
        status: position % 2 === 0 ? 'needs_support' : 'on_track',
        note, prompt: position === 104 ? ' ＠context' : question,
        created_at: '2025-11-24T12:00:00.123456+00:00',
        weekly_period: position === 1 ? {
          opens_at: '2025-11-24T06:00:00Z', closes_at: '2025-12-01T06:00:00Z', time_zone: 'America/Chicago',
        } : null,
      }
    })
    const { errors } = await useFixture(exportContext, origin, { history, failExportOnce: true, expireExportMembership: true })
    const page = await exportContext.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(app + 'groups/' + groupId)
    await signIn(page)
    const feed = page.getByRole('region', { name: 'Recent check-ins' })
    await feed.getByRole('combobox', { name: 'Show check-ins' }).selectOption('needs_support')
    const exportButton = feed.getByRole('button', { name: 'Download my check-ins' })
    let downloads = 0
    page.on('download', () => { downloads += 1 })
    await exportButton.click()
    await feed.getByText('Unable to download your check-ins. Try again.').waitFor()
    assert.equal(downloads, 0, 'A failed export never starts a partial download')

    const [file] = await Promise.all([page.waitForEvent('download'), exportButton.click()])
    assert.equal(file.suggestedFilename(), 'daily-bread-check-ins.csv')
    const csv = await readFile(await file.path(), 'utf8')
    const [header, ...records] = csv.trimEnd().split('\r\n')
    assert.equal(header, '\uFEFF"Posted at","Status","Question","Answer","Week opens","Week closes","Weekly time zone"')
    assert.equal(records.length, 102)
    assert.match(records[0], /"Text —  ＠context","Text — =1\+1"/)
    assert.match(records.at(-1), /"Oldest check-in with ""quotes"", commas,\nand a new line","2025-11-24T06:00:00Z","2025-12-01T06:00:00Z","America\/Chicago"/)
    assert.match(csv, /"On track"/)
    assert.doesNotMatch(csv, /Another member/)
    await feed.getByText('Your check-in download started.').waitFor()

    await exportButton.click()
    await feed.getByText('Your group membership changed. Refresh the group to continue.').waitFor()
    assert.equal(downloads, 1)
    assert.deepEqual(errors, [])
    console.log('Passed personal CSV export, later-page retry, weekly date preservation, and membership recheck.')
  } finally {
    await exportContext.close()
  }

  const weeklyOwner = await browser.newContext()
  try {
    const { errors } = await useFixture(weeklyOwner, origin, { owner: true, failProgressOnce: true })
    const page = await weeklyOwner.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(app + 'groups/' + groupId)
    await signIn(page)
    const weekly = page.getByRole('region', { name: 'Weekly check-in' })
    await enter(weekly.getByLabel('Group time zone'), 'UTC')
    await weekly.getByRole('button', { name: 'Enable weekly check-ins' }).click()
    await weekly.getByText(/^Starts /).waitFor()
    const progress = weekly.getByRole('region', { name: 'Your weekly progress' })
    await progress.getByText('Unable to load your weekly progress.').waitFor()
    await progress.getByRole('button', { name: 'Retry' }).click()
    await progress.getByText('Your completed weeks will appear here.').waitFor()
    await weekly.getByRole('button', { name: 'Cancel weekly start' }).click()
    await weekly.getByText('Weekly check-ins are paused.').waitFor()
    await progress.getByText('Your completed weeks will appear here.').waitFor()
    const roster = page.getByRole('region', { name: 'Members' })
    await roster.getByText('Group owner (you)').waitFor()
    assert.equal(await roster.getByRole('button', { name: /^Remove/ }).count(), 0)
    await jumpToSection(page, 'Settings', 'settings-heading')
    const rename = page.getByRole('form', { name: 'Rename group' })
    await page.setViewportSize({ width: 435, height: 520 })
    await jumpToSection(page, 'Check in', 'check-in-heading')
    const checkIn = page.locator('#check-in-form')
    await checkIn.getByLabel('Your update').focus()
    await assertShortcutBarCoversLabel(checkIn.locator('label').filter({ hasText: 'Your update' }))
    await jumpToSection(page, 'Settings', 'settings-heading')
    await assertShortcutBarCoversLabel(rename.locator('label'))
    await enter(rename.getByLabel(/Group name/), 'Wednesday readers')
    await rename.getByRole('button', { name: 'Save group name' }).click()
    await page.getByRole('heading', { name: 'Wednesday readers', exact: true }).waitFor()
    await page.reload()
    await page.getByRole('heading', { name: 'Wednesday readers', exact: true }).waitFor()
    assert.deepEqual(errors, [])
    console.log('Passed owner scheduling, empty progress and retry, pausing, and renaming.')
  } finally {
    await weeklyOwner.close()
  }

  const removalOwner = await browser.newContext({ viewport: { width: 320, height: 667 } })
  try {
    const { requests, errors } = await useFixture(removalOwner, origin, {
      owner: true, memberRemoval: true, history: [{
        id: '44000000-0000-4000-a000-000000000025',
        group_id: groupId, user_id: '11000000-0000-4000-a000-000000000003', author_name: 'Casey',
        note: 'Check-in Casey posted before removal', status: 'on_track', prompt: question,
        created_at: '2026-11-24T12:00:00Z',
      }],
    })
    const page = await removalOwner.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(app + 'groups/' + groupId)
    await signIn(page)
    const roster = page.getByRole('region', { name: 'Members' })
    const remove = roster.getByRole('button', { name: 'Remove Casey', exact: true })
    await jumpToSection(page, 'Members', 'group-members-heading')
    await remove.click()
    const dialog = page.getByRole('dialog', { name: 'Remove Casey?' })
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(requests.removals, 0)

    await remove.click()
    const confirm = dialog.getByRole('button', { name: 'Remove member', exact: true })
    await confirm.click()
    await dialog.getByText(/This membership changed/).waitFor()
    assert.equal(await confirm.isDisabled(), true)
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })

    await remove.click()
    await confirm.click()
    await roster.getByText('Casey was removed from the group.').waitFor()
    await page.waitForFunction(() => document.activeElement?.id === 'group-members-heading')
    await remove.waitFor({ state: 'hidden' })
    await roster.getByText('Group owner (you)').waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    assert.equal(requests.removals, 2)
    await page.reload()
    await roster.getByText('Group owner (you)').waitFor()
    assert.equal(await remove.count(), 0)
    const feed = page.getByRole('region', { name: 'Recent check-ins' })
    await feed.getByText('Check-in Casey posted before removal').waitFor()
    assert.deepEqual(errors, [])
    console.log('Passed owner removal confirmation, stale membership recovery, and retained history.')
  } finally {
    await removalOwner.close()
  }

  const weeklyMember = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'UTC' })
  try {
    const historyPosts = Array.from({ length: 5 }, (_, index) => ({
      id: '44000000-0000-4000-a000-' + String(index + 1).padStart(12, '0'),
      group_id: groupId, user_id: userId, author_name: 'Member fixture',
      status: index === 0 ? 'needs_support' : 'on_track',
      prompt: question, note: 'Previous weekly answer ' + (index + 1),
      created_at: new Date(Date.UTC(2026, 10, 24 - index * 7)).toISOString(),
      weekly_period: {
        opens_at: new Date(Date.UTC(2026, 10, 22 - index * 7, 15)).toISOString(),
        closes_at: new Date(Date.UTC(2026, 10, 29 - index * 7, 15)).toISOString(),
        time_zone: 'Asia/Tokyo',
      },
    }))
    historyPosts.push(
      { ...historyPosts[4], id: '44000000-0000-4000-a000-000000000006', user_id: ownerId, note: 'Another member’s weekly answer' },
      { ...historyPosts[4], id: '44000000-0000-4000-a000-000000000007', weekly_period: null, note: 'My ad hoc answer' },
    )
    const { requests, errors } = await useFixture(weeklyMember, origin, { weekly: true, history: historyPosts })
    const page = await weeklyMember.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(app + 'groups/' + groupId)
    await signIn(page)
    const weekly = page.getByRole('region', { name: 'Weekly check-in' })
    const progress = weekly.getByRole('region', { name: 'Your weekly progress' })
    await progress.getByText('5 weeks checked in', { exact: true }).waitFor()
    await progress.getByText('Nov 23, 2026', { exact: true }).waitFor()
    assert.equal(await progress.getByRole('listitem').count(), 4)
    const form = weekly.getByRole('form', { name: 'Weekly check-in' })
    await form.getByRole('combobox').click()
    await page.getByRole('option', { name: 'On track' }).click()
    const note = form.getByLabel('Your update')
    await enter(note, 'A weekly answer from the submission smoke test')
    const submit = form.getByRole('button', { name: 'Post weekly check-in' })
    await submit.click()
    await form.getByText('What helped you this week?', { exact: true }).waitFor()
    assert.equal(await note.inputValue(), 'A weekly answer from the submission smoke test')
    await submit.click()
    await weekly.getByText('You submitted this week’s check-in.').waitFor()
    await progress.getByText('6 weeks checked in', { exact: true }).waitFor()

    await page.reload()
    await weekly.getByText('You submitted this week’s check-in.').waitFor()
    await progress.getByText('6 weeks checked in', { exact: true }).waitFor()
    const history = page.getByRole('region', { name: 'Recent check-ins' })
    const savedAnswer = history.getByRole('listitem').filter({ hasText: 'A weekly answer from the submission smoke test' })
    await savedAnswer.getByText(/^Week of /).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Post check-in', exact: true }).count(), 1)
    assert.equal(requests.weeklyPosts, 2)
    assert.deepEqual(errors, [])
    console.log('Passed member posting, stale-question recovery, saved history, and personal weekly progress.')
  } finally {
    await weeklyMember.close()
  }

  for (const legacyHistory of [false, true]) {
    const historyContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
    try {
      const history = Array.from({ length: 42 }, (_, index) => {
        const position = 42 - index
        return {
          id: '33000000-0000-4000-a000-' + String(position).padStart(12, '0'),
          group_id: groupId, user_id: position % 3 === 0 ? userId : ownerId,
          author_name: position % 3 === 0 ? 'Member fixture' : 'Group owner',
          status: position % 2 === 0 ? 'needs_support' : 'on_track',
          note: 'History entry ' + position, prompt: question,
          created_at: position > 2 ? '2025-11-24T12:00:00.123456+00:00' : '2025-11-24T12:00:00.123455+00:00',
          weekly_period: !legacyHistory && position === 22 ? {
            opens_at: '2025-11-24T00:00:00Z', closes_at: '2025-12-01T00:00:00Z', time_zone: 'UTC',
          } : null,
        }
      })
      const { errors } = await useFixture(historyContext, origin, { history, legacyHistory, failSupportOnce: true })
      const page = await historyContext.newPage()
      page.setDefaultTimeout(10000)
      await page.goto(app + 'groups/' + groupId)
      await signIn(page)
      const feed = page.getByRole('region', { name: 'Recent check-ins' })
      const older = feed.getByRole('button', { name: 'Load older check-ins' })
      const entries = feed.getByText(/^History entry \d+$/)
      await older.waitFor()
      assert.deepEqual(await entries.allTextContents(), history.slice(0, 20).map((post) => post.note))

      const form = page.locator('#check-in-form')
      await form.getByRole('combobox').click()
      await page.getByRole('option', { name: 'On track' }).click()
      await form.getByLabel('Your update').fill('New post while reading history')
      await form.getByRole('button', { name: 'Post check-in' }).click()
      await feed.getByText('New post while reading history').waitFor()
      await older.focus()
      await page.keyboard.press('Enter')
      await feed.getByRole('alert').waitFor()
      assert.equal(await entries.count(), 20)

      assert.equal(await older.evaluate((button) => document.activeElement === button), true)
      await page.keyboard.press('Enter')
      const firstOlder = feed.getByRole('listitem').filter({ hasText: /History entry 22$/ })
      await firstOlder.waitFor()
      await page.waitForFunction(() => document.activeElement?.textContent?.includes('History entry 22'))
      if (!legacyHistory) await firstOlder.getByText(/^Week of /).waitFor()
      assert.deepEqual(await entries.allTextContents(), history.slice(0, 40).map((post) => post.note))

      await older.click()
      await feed.getByText('History entry 1', { exact: true }).waitFor()
      await older.waitFor({ state: 'hidden' })
      assert.deepEqual(await entries.allTextContents(), history.map((post) => post.note))
      assert.equal(await feed.getByRole('listitem').count(), 43)
      assert.match(await feed.getByRole('listitem').first().innerText(), /New post while reading history/)
      await jumpToSection(page, 'Members', 'group-members-heading')
      const sections = page.getByRole('navigation', { name: 'Group sections' })
      assert.equal(await sections.evaluate((nav) => {
        const rect = nav.getBoundingClientRect()
        return rect.top >= document.getElementById('app-top-bar').getBoundingClientRect().bottom && rect.bottom <= innerHeight
      }), true, 'The group shortcuts should stay visible at the end of a long history')
      await sections.getByRole('button', { name: 'History', exact: true }).click()
      await page.waitForFunction(() => document.activeElement?.id === 'feed-heading')
      await assertHeadingVisible(page, 'feed-heading')

      await feed.getByRole('button', { name: 'Refresh' }).click()
      await older.waitFor()
      assert.deepEqual(await entries.allTextContents(), history.slice(0, 19).map((post) => post.note))

      const filter = feed.getByRole('combobox', { name: 'Show check-ins' })
      await filter.selectOption('mine')
      await feed.getByText('History entry 3', { exact: true }).waitFor()
      assert.deepEqual(await entries.allTextContents(),
        history.filter((post) => post.user_id === userId).map((post) => post.note))
      await feed.getByText('New post while reading history').waitFor()

      await filter.selectOption('needs_support')
      await feed.getByText('Unable to load check-ins. Check your connection and try again.').waitFor()
      assert.equal(await form.getByLabel('Your update').isEnabled(), true)
      await form.getByRole('combobox').click()
      await page.getByRole('option', { name: 'On track' }).click()
      await form.getByLabel('Your update').fill('Posted while the history request failed')
      await form.getByRole('button', { name: 'Post check-in' }).click()
      await form.getByText('Check-in posted.').waitFor()
      await feed.getByRole('button', { name: 'Try again' }).click()
      await older.waitFor()
      await older.click()
      await feed.getByText('History entry 2', { exact: true }).waitFor()
      assert.deepEqual(await entries.allTextContents(),
        history.filter((post) => post.status === 'needs_support').map((post) => post.note))
      assert.equal(await feed.getByText('Posted while the history request failed').count(), 0)

      await filter.selectOption('all')
      await feed.getByText('Posted while the history request failed').waitFor()
      assert.equal(await feed.getByRole('listitem').count(), 20)
      assert.deepEqual(errors, [])
      console.log('Passed history paging, filters, and posting during a feed failure using the ' +
        (legacyHistory ? 'legacy table.' : 'weekly history view.'))
    } finally {
      await historyContext.close()
    }
  }
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser?.close()
  if (server) await new Promise((resolve) => server.httpServer.close(resolve))
  if (relative(temporaryRoot, output).startsWith('daily-bread-browser-')) {
    await rm(output, { recursive: true, force: true })
  }
}
