// The real app in a real browser against the local Supabase stack: sign-up,
// writes, reloads and new sessions all read what the database actually saved.
// It leaves throwaway accounts behind; `db:reset` removes them.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { isLoopback, localStack, root } from '../scripts/local-stack.mjs'

const run = randomUUID().slice(0, 8)
const groupName = `Persistence ${run}`
const renamed = `Renamed ${run}`
const ownerPost = `Owner update ${run}`
const memberPost = `Member update ${run}`
const reply = `Reply to the discussion ${run}`
const answerText = `A guided answer ${run}`
const problems = []
let server
let browser

// A new browser context has no stored session, so nothing can come from a cache.
async function openPage(app, { refusals = false } = {}) {
  const context = await browser.newContext()
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (isLoopback(url.href)) return route.continue()
    problems.push(`External request to ${url.hostname}`)
    return route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400 && !(refusals && response.status() === 403)) {
      problems.push(`${response.status()} ${response.url()}`)
    }
  })
  await page.goto(app)
  return page
}

const newCredentials = () => ({ email: `browser-${randomUUID()}@example.com`, password: `Browser-${randomUUID()}` })

async function signUp(app) {
  const account = newCredentials()
  const page = await openPage(`${app}create-account`)
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('heading', { name: 'My groups' }).waitFor()
  return { page, account }
}

async function signInAgain(address, account, options) {
  const page = await openPage(address, options)
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  return page
}

const heading = (page, name) => page.getByRole('heading', { name, exact: true })
const community = (page) => page.locator('#community')
const article = (page, text) => community(page).locator('article[data-type]').filter({ hasText: text })
const refresh = (page) => community(page).getByRole('button', { name: 'Refresh' }).click()

async function publish(page, text) {
  const form = page.getByRole('form', { name: 'Share with your group' })
  await form.getByRole('textbox').fill(text)
  await form.getByRole('button', { name: 'Post' }).click()
  await form.getByText(/^Posted\./).waitFor()
  return form
}

async function dailyGroup(app) {
  const { page: owner, account: ownerAccount } = await signUp(app)
  assert.match(await owner.title(), /^\[Local\]/)
  await owner.getByRole('link', { name: 'Create a group' }).click()
  await owner.getByLabel(/Group name/).fill(groupName)
  await owner.getByRole('button', { name: 'Create group', exact: true }).click()
  await owner.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await heading(owner, groupName).waitFor()
  const groupUrl = owner.url()
  await heading(owner, 'Today’s participation').waitFor()
  await owner.getByRole('button', { name: /^Check in/ }).click()
  await heading(owner, 'Counted for today').waitFor()
  await owner.reload()
  await heading(owner, 'Counted for today').waitFor()
  await owner.getByRole('link', { name: 'Check-in history' }).click()
  await owner.getByRole('group', { name: 'Check-in calendar' }).locator('[data-state="checked"]').waitFor()
  await owner.goto(groupUrl)
  await publish(owner, ownerPost)
  console.log('Passed sign-up, a group from a name alone, and a check-in that survives reload and shows in history.')

  await owner.getByRole('button', { name: /· invite/ }).click()
  await owner.getByRole('button', { name: 'Create new invite link' }).click()
  const invite = await owner.getByLabel('Invite link').inputValue()
  await owner.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  const { page: member, account: memberAccount } = await signUp(app)
  await member.goto(invite)
  await member.getByRole('button', { name: 'Join group', exact: true }).click()
  await heading(member, groupName).waitFor()
  await article(member, ownerPost).waitFor()
  await member.getByText('Joins next period').waitFor()
  await article(member, ownerPost).getByRole('button', { name: /^Encourage/ }).click()
  await article(member, ownerPost).getByRole('button', { name: 'Encourage, 1' }).waitFor()
  // Encouraging someone is not a check-in; writing is.
  await member.reload()
  await member.getByRole('button', { name: /^Check in/ }).waitFor()
  const composer = await publish(member, memberPost)
  await composer.getByText('Posted. Counted as your check-in.').waitFor()
  await heading(member, 'Counted for today').waitFor()
  console.log('Passed invitation and join, encouragement without credit, and a post that checks in.')

  await refresh(owner)
  await article(owner, memberPost).getByRole('button', { name: 'Pin for today' }).click()
  const discussion = (page) => page.getByRole('region', { name: 'Today’s discussion' })
  await discussion(owner).getByText(memberPost).waitFor()
  await member.reload()
  const replying = discussion(member).getByRole('form', { name: 'Reply to today’s discussion' })
  await replying.getByRole('textbox').fill(reply)
  await replying.getByRole('button', { name: 'Send reply' }).click()
  await discussion(member).getByText(reply).waitFor()
  await refresh(owner)
  await discussion(owner).getByText(reply).waitFor()
  assert.equal(await community(owner).getByText(memberPost).count(), 1)
  await discussion(owner).getByRole('button', { name: 'Unpin' }).click()
  await discussion(owner).waitFor({ state: 'detached' })
  await article(owner, memberPost).getByText(reply).waitFor()
  console.log('Passed pinning, replying across two members, and unpinning.')

  await owner.getByRole('link', { name: 'Manage group' }).click()
  await owner.getByLabel(/Group name/).fill(renamed)
  await owner.getByRole('button', { name: 'Save who you are' }).click()
  await owner.getByText('Saved. Applies now.').waitFor()
  await owner.getByRole('link', { name: `Back to ${renamed}` }).click()
  await heading(owner, renamed).waitFor()
  const returning = await signInAgain(groupUrl, ownerAccount)
  await heading(returning, renamed).waitFor()
  await article(returning, memberPost).waitFor()
  console.log('Passed a new session reading the saved name, check-in and community.')

  await member.reload()
  await member.getByRole('button', { name: /members$/ }).click()
  await member.getByRole('button', { name: 'Leave group', exact: true }).click()
  await member.getByRole('button', { name: 'Leave this group' }).click()
  await heading(member, 'My groups').waitFor()
  const departed = await signInAgain(groupUrl, memberAccount, { refusals: true })
  await heading(departed, 'Group not found').waitFor()
  await owner.reload()
  await article(owner, memberPost).waitFor()
  console.log('Passed leaving: access ends and the group keeps the history.')
}

// A signed-up account that can call the public RPCs.
async function apiMember(stack) {
  const account = newCredentials()
  const client = createClient(stack.url, stack.key, { auth: { persistSession: false } })
  const rpc = async (name, args) => {
    const { data, error } = await client.rpc(name, args)
    assert.equal(error, null, `${name}: ${error?.message}`)
    return data
  }
  const signedUp = await client.auth.signUp(account)
  assert.equal(signedUp.error, null)
  return { account, rpc }
}

// Settings and goals without a screen yet are arranged through the public RPCs.
async function guidedGroup(app, stack) {
  const { account, rpc } = await apiMember(stack)
  const groupId = randomUUID()
  const question = `What helped today? ${run}`
  await rpc('create_group_with_config', { group_id: groupId, config: {
    name: `Guided ${run}`, time_zone: 'America/Chicago', check_in: { mode: 'guided', question },
  } })
  await rpc('submit_check_in', { check_in_id: randomUUID(), target_group_id: groupId, check_in_status: 'on_track',
    check_in_note: `Before the redesign ${run}`, expected_prompt: question })
  const goalId = randomUUID()
  await rpc('save_goal', { goal_id: goalId, group_id: groupId, expected_revision: null, definition: {
    name: `Campaign ${run}`, kind: 'independent_campaign', method: 'add', unit: 'steps', collective_target: 1,
  } })
  const practiceId = randomUUID()
  const goalResponse = `A response kept on the goal ${run}`
  await rpc('save_goal', { goal_id: practiceId, group_id: groupId, expected_revision: null, definition: {
    name: `Practice ${run}`, kind: 'goal', method: 'complete', rhythm: 'daily',
    response_mode: 'optional', response_prompt: 'How did it go?',
  } })
  const before = await rpc('get_group_page', { group_id: groupId })
  await rpc('record_goal_activity', { goal_id: goalId, request_id: randomUUID(), expected_local_date: before.today,
    kind: 'add', amount: 1 })

  const page = await signInAgain(`${app}groups/${groupId}`, account)
  const field = page.getByLabel('Your answer')
  await field.waitFor()
  await article(page, `Before the redesign ${run}`).getByText(/Earlier check-in/).waitFor()
  const celebration = community(page).locator('article[data-type="celebration"]')
  await celebration.getByText(`Campaign ${run} reached its goal`).waitFor()
  assert.equal(await celebration.count(), 1)
  const practice = goalCard(page, practiceId)
  await practice.getByRole('button', { name: 'Mark done' }).click()
  await practice.locator('[data-response]').getByRole('textbox').fill(goalResponse)
  await practice.locator('[data-response]').getByRole('button', { name: 'Mark done' }).click()
  await practice.getByText('still needs your answer').waitFor()
  await field.fill(answerText)
  await page.getByRole('button', { name: 'Post and check in' }).click()
  await heading(page, 'Counted for today').waitFor()
  await article(page, answerText).getByText(question).waitFor()
  await page.reload()
  await article(page, answerText).waitFor()
  assert.equal(await community(page).getByText(answerText).count(), 1)
  assert.equal(await celebration.count(), 1)
  assert.equal(await community(page).getByText(goalResponse).count(), 0)
  // The guided answer, the earlier check-in and the celebration; nothing else.
  assert.equal(await community(page).locator('article[data-type]').count(), 3)
  console.log('Passed a goal record leaving the question open, one guided post, one celebration, and a legacy check-in.')
}

const goalCard = (page, id) => page.locator(`article[data-goal="${id}"]`)

async function goals(app, stack) {
  const owner = await apiMember(stack)
  const member = await apiMember(stack)
  const groupId = randomUUID()
  await owner.rpc('create_group_with_config', { group_id: groupId, config: {
    name: `Goals ${run}`, time_zone: 'America/Chicago', personal_goals_allowed: true,
  } })
  const [invite] = await owner.rpc('create_group_invite', { target_group_id: groupId })
  await member.rpc('join_group_by_invite', { invite_token: invite.token })

  async function add(by, definition) {
    const id = randomUUID()
    await by.rpc('save_goal', { goal_id: id, group_id: groupId, expected_revision: null, definition })
    return id
  }
  const shared = (definition) => add(owner, { kind: 'goal', ...definition })
  const reading = await shared({ name: 'Reading', method: 'complete', rhythm: 'daily' })
  await add(owner, { name: 'Reading drive', kind: 'linked_campaign', source_goal_id: reading, collective_target: 1 })
  const miles = await shared({ name: 'Miles', method: 'add', unit: 'miles', rhythm: 'weekly', target: 10 })
  const sprint = await add(owner, { name: 'Mile sprint', kind: 'linked_campaign', source_goal_id: miles, collective_target: 20 })
  const diet = await shared({
    name: 'Diet', method: 'complete', rhythm: 'daily', response_mode: 'required', response_prompt: 'How did it go?',
  })
  const walk = await add(owner, { name: 'Walk challenge', kind: 'independent_campaign', method: 'complete', collective_target: 2 })
  const stretch = await add(member, { name: 'Stretch', kind: 'goal', scope: 'personal', method: 'complete', rhythm: 'daily' })
  const savings = await add(member, {
    name: 'Savings', kind: 'goal', scope: 'personal', method: 'update', unit: 'dollars', direction: 'increase',
    rhythm: 'one_time', target: 1000, widgets: ['measurement_history'],
  })

  const url = `${app}groups/${groupId}`
  const first = await signInAgain(url, owner.account)
  const second = await signInAgain(url, member.account)
  const celebrations = (page, name) => community(page).locator('article[data-type="celebration"]')
    .filter({ hasText: `${name} reached its goal` })
  const reload = async (page) => {
    await page.reload()
    await page.getByRole('status', { name: 'Loading the community' }).waitFor({ state: 'detached' })
  }

  // One reading fills the goal and its campaign, with one celebration.
  await goalCard(first, reading).getByRole('button', { name: 'Mark done' }).click()
  await goalCard(first, reading).getByText('Reading drive reached its target!').waitFor()
  await reload(first)
  await goalCard(first, reading).getByText('Done today', { exact: true }).waitFor()
  await celebrations(first, 'Reading drive').waitFor()
  assert.equal(await celebrations(first, 'Reading drive').count(), 1)
  console.log('Passed one record filling a goal and its campaign, celebrated once.')

  // The sprint has no control of its own; adding to the source advances both.
  assert.equal(await goalCard(first, sprint).getByRole('textbox').count(), 0)
  await goalCard(first, miles).getByLabel('Other amount').fill('6')
  await goalCard(first, miles).getByRole('button', { name: 'Add', exact: true }).click()
  await goalCard(first, miles).getByText('Saved: +6 miles.').waitFor()
  await reload(first)
  await goalCard(first, miles).getByRole('button', { name: 'Add 6 miles' }).waitFor()
  assert.match(await goalCard(first, sprint).innerText(), /\b6\b[^\n]*20|\b6\b\s+of 20/)
  console.log('Passed one logging control advancing the goal and its sprint.')

  const meals = goalCard(first, diet)
  await meals.getByRole('button', { name: 'Mark done' }).click()
  assert.equal(await meals.locator('[data-response]').getByRole('button', { name: 'Mark done' }).isEnabled(), false)
  await meals.getByRole('button', { name: 'Cancel' }).click()
  await meals.getByRole('button', { name: 'Not yet today' }).click()
  await meals.getByRole('button', { name: 'Report not yet' }).click()
  await meals.getByText('Saved as “not yet”.').waitFor()
  await meals.getByRole('button', { name: 'Mark done' }).click()
  await meals.locator('[data-response]').getByRole('textbox').fill(`Cooked at home ${run}`)
  await meals.locator('[data-response]').getByRole('button', { name: 'Mark done' }).click()
  await meals.getByText('Marked done.').waitFor()
  assert.equal(await community(first).getByText(`Cooked at home ${run}`).count(), 0)
  console.log('Passed a required response for done, none for “not yet”, and nothing posted.')

  await goalCard(first, walk).getByRole('button', { name: /^Mark complete/ }).click()
  await goalCard(first, walk).getByText('Marked done.').waitFor()
  await reload(second)
  await goalCard(second, walk).getByRole('button', { name: /^Mark complete/ }).click()
  await goalCard(second, walk).getByText('Walk challenge reached its target!').waitFor()
  await reload(second)
  assert.equal(await goalCard(second, walk).getByRole('button', { name: /^Mark complete/ }).count(), 0)
  await celebrations(second, 'Walk challenge').waitFor()
  assert.equal(await celebrations(second, 'Walk challenge').count(), 1)
  console.log('Passed a one-time challenge reached by one completion from each member.')

  for (const value of ['450', '600']) {
    await goalCard(second, savings).getByLabel('New value').fill(value)
    await goalCard(second, savings).getByRole('button', { name: 'Save', exact: true }).click()
    await goalCard(second, savings).getByText(`Saved: ${value} dollars.`).waitFor()
  }
  await reload(second)
  assert.match(await goalCard(second, savings).locator('[data-figure]').first().innerText(), /^600$/)
  await goalCard(second, savings).getByRole('link', { name: /Details and history/ }).click()
  await heading(second, 'Your records').waitFor()
  for (const value of ['600 dollars', '450 dollars']) await second.getByText(value, { exact: true }).first().waitFor()
  console.log('Passed two readings: the latest shows and both are kept.')

  await reload(first)
  for (const [id, name] of [[stretch, 'Stretch'], [savings, 'Savings']]) {
    await first.getByRole('button', { name: new RegExp(`^${name}`) }).click()
    const card = goalCard(first, id)
    await card.getByText(/records on this goal/).waitFor()
    assert.equal(await card.getByRole('textbox').count(), 0)
    assert.equal(await card.getByRole('button', { name: /^(Mark|Add|Save|Not yet|Remove|Change)/ }).count(), 0)
  }
  console.log('Passed another member’s personal goals: visible, and read-only.')
}

// A group configured entirely through the screens: studio, goals, then changes.
async function configured(app) {
  const { page } = await signUp(app)
  const save = (name) => page.getByRole('button', { name, exact: true }).click()
  const radio = (name) => page.getByRole('radio', { name })
  const dialog = page.getByRole('dialog')
  await page.getByRole('link', { name: 'Create a group' }).click()
  await page.getByLabel(/Group name/).fill(`Studio ${run}`)
  await radio(/^Answer a question/).check()
  await page.getByRole('textbox', { name: 'Question' }).fill('What helped today?')
  await save('Add goal')
  await dialog.getByLabel(/Goal name/).fill('Weekly miles')
  await dialog.getByRole('radio', { name: /^Build up a total/ }).check()
  await dialog.getByLabel(/^Unit/).fill('miles')
  await dialog.getByRole('radio', { name: /^Both/ }).check()
  await dialog.getByLabel(/^Target/).fill('10')
  await dialog.getByLabel(/^Shared target/).fill('100')
  await save('Add to group')
  await save('Add sprint')
  await dialog.getByLabel(/Sprint name/).fill('Mile push')
  await dialog.getByLabel(/^Shared target/).fill('50')
  await save('Add to group')
  await save('Add challenge')
  await dialog.getByLabel(/Challenge name/).fill('Five trails')
  await dialog.getByRole('radio', { name: /^Mark it done/ }).check()
  await dialog.getByLabel(/^Shared target/).fill('5')
  await save('Add to group')
  await save('Feature Weekly miles')
  await page.getByRole('switch', { name: /personal goals/ }).check()
  await save('Create group')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await heading(page, `Studio ${run}`).waitFor()
  const groupUrl = page.url()
  const goalNamed = (name) => page.locator('article[data-goal]').filter({ has: page.getByRole('heading', { name, exact: true }) })
  for (const name of ['Weekly miles', 'Mile push', 'Five trails']) await goalNamed(name).waitFor()
  console.log('Passed a group created with a guided question, a goal, a sprint, and a challenge.')

  // Featuring moves a goal to the top; clearing it moves it back, never copying.
  const featured = page.locator('[data-region="featured"] article[data-goal]')
  const feature = async (name) => {
    await page.getByRole('link', { name: 'Manage group' }).click()
    await save(name)
    await page.getByText('Saved.', { exact: true }).waitFor()
    await page.goto(groupUrl)
    await goalNamed('Weekly miles').waitFor()
    assert.equal(await goalNamed('Weekly miles').count(), 1)
  }
  assert.equal(await featured.count(), 1)
  await feature('Stop featuring Weekly miles')
  assert.equal(await featured.count(), 0)
  await feature('Feature Weekly miles')
  assert.equal(await featured.count(), 1)
  console.log('Passed featuring and clearing a goal: it moves and never doubles.')

  await page.getByRole('link', { name: 'Add your goal' }).click()
  await page.getByLabel(/Goal name/).fill('Savings')
  await radio(/^Track a changing value/).check()
  await page.getByLabel(/^Unit/).fill('dollars')
  await radio('Going up').check()
  await page.getByLabel(/^Target value/).fill('500')
  await save('Add personal goal')
  await goalNamed('Savings').waitFor()
  console.log('Passed adding a personal goal.')

  await page.getByRole('link', { name: 'Manage group' }).click()
  await radio(/^Selected days/).check()
  await page.getByRole('checkbox', { name: 'Mon' }).check()
  await radio(/^One tap/).check()
  await save('Save check-in')
  await page.getByText(/^Saved\./).waitFor()
  await page.reload()
  await page.getByRole('alert').filter({ hasText: /Starting|Starts|From/ }).first().waitFor()
  await radio(/^Daily/).check()
  await save('Save check-in')
  await page.getByText(/^Saved\./).waitFor()
  await save('Move up Five trails')
  await page.getByText('Saved.', { exact: true }).waitFor()
  await save('Archive Mile push')
  await dialog.getByRole('button', { name: 'Archive' }).click()
  await page.getByText(/Archived Mile push/).waitFor()
  console.log('Passed pending schedule changes, reordering, and archiving.')

  await page.goto(groupUrl)
  const miles = goalNamed('Weekly miles')
  await miles.getByLabel('Other amount').fill('4')
  await miles.getByRole('button', { name: 'Add', exact: true }).click()
  await miles.getByText('Saved: +4 miles.').waitFor()
  await miles.getByRole('link', { name: 'Edit Weekly miles' }).click()
  await page.getByText(/already has history/).waitFor()
  await page.getByLabel(/Goal name/).fill('Miles each week')
  await page.getByLabel(/^Target \(miles\)/).fill('12')
  await save('Save changes')
  await page.getByRole('button', { name: 'Edit Miles each week' }).waitFor()
  await page.goto(groupUrl)
  await goalNamed('Miles each week').getByText(/12 miles/).first().waitFor()
  console.log('Passed editing a goal with history: its name now, its target next period.')
}

try {
  const stack = localStack()
  process.env.VITE_SUPABASE_URL = stack.url
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = stack.key
  // A separate port and cache leave any running development server alone.
  server = await createServer({
    root, mode: 'localstack', logLevel: 'error', cacheDir: 'node_modules/.vite-browser-test',
    server: { port: 5181, strictPort: false },
    // A cache left by earlier code would be rebuilt mid-test and reload the page.
    optimizeDeps: { force: true },
  })
  await server.listen()
  const app = server.resolvedUrls.local[0]
  browser = await chromium.launch({ executablePath: process.env.DAILY_BREAD_TEST_BROWSER_PATH || undefined })
  console.log(`Testing ${app} against ${stack.url}.`)
  await dailyGroup(app)
  await guidedGroup(app, stack)
  await goals(app, stack)
  await configured(app)
  assert.deepEqual(problems, [])
  console.log('Passed the real-persistence browser test.')
} catch (error) {
  console.error(error.message)
  if (problems.length) console.error(problems.join('\n'))
  process.exitCode = 1
} finally {
  await browser?.close()
  await server?.close()
}
