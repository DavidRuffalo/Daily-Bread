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
  await owner.getByLabel(/Group name/).fill(groupName)
  await owner.getByRole('button', { name: 'Create group', exact: true }).click()
  await owner.getByRole('link', { name: /Open group/ }).first().click()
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

  await owner.getByRole('button', { name: /invite & settings/ }).click()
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

  await owner.getByRole('button', { name: /invite & settings/ }).click()
  const rename = owner.getByRole('form', { name: 'Rename group' })
  await rename.getByLabel(/Group name/).fill(renamed)
  await rename.getByRole('button', { name: 'Save group name' }).click()
  await rename.getByText('Group name saved.').waitFor()
  await owner.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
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

// Settings and goals without a screen yet are arranged through the public RPCs.
async function guidedGroup(app, stack) {
  const account = newCredentials()
  const client = createClient(stack.url, stack.key, { auth: { persistSession: false } })
  const rpc = async (name, args) => {
    const { data, error } = await client.rpc(name, args)
    assert.equal(error, null, `${name}: ${error?.message}`)
    return data
  }
  const signedUp = await client.auth.signUp(account)
  assert.equal(signedUp.error, null)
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
  await field.fill(answerText)
  await page.getByRole('button', { name: 'Post and check in' }).click()
  await heading(page, 'Counted for today').waitFor()
  await article(page, answerText).getByText(question).waitFor()
  await page.reload()
  await article(page, answerText).waitFor()
  assert.equal(await community(page).getByText(answerText).count(), 1)
  assert.equal(await celebration.count(), 1)
  console.log('Passed a goal record leaving the question open, one guided post, one celebration, and a legacy check-in.')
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
