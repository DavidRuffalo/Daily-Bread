// The real app in a real browser against the local Supabase stack: sign-up,
// writes, reloads and new sessions all read what the database actually saved.
// It leaves throwaway accounts behind; `db:reset` removes them.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { isLoopback, localStack, root } from '../scripts/local-stack.mjs'

const run = randomUUID().slice(0, 8)
const groupName = `Persistence ${run}`
const renamed = `Renamed ${run}`
const ownerPost = `Owner update ${run}`
const memberPost = `Member update ${run}`
const problems = []
let server
let browser

// A new browser context has no stored session, so nothing can come from a cache.
async function openPage(app) {
  const context = await browser.newContext()
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (isLoopback(url.href)) return route.continue()
    if (!url.hostname.startsWith('fonts.g')) problems.push(`External request to ${url.hostname}`)
    return route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`)
  })
  await page.goto(app)
  return page
}

async function signUp(app) {
  const account = { email: `browser-${randomUUID()}@example.com`, password: `Browser-${randomUUID()}` }
  const page = await openPage(`${app}create-account`)
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('heading', { name: 'My groups' }).waitFor()
  return { page, account }
}

async function signInAgain(address, account) {
  const page = await openPage(address)
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Password').fill(account.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  return page
}

async function postCheckIn(page, text) {
  const form = page.locator('#check-in-form')
  await form.getByRole('combobox').click()
  await page.getByRole('option', { name: 'On track' }).click()
  await form.getByLabel('Your update').fill(text)
  await form.getByRole('button', { name: 'Post check-in' }).click()
  await page.getByText('Check-in posted.').waitFor()
}

const heading = (page, name) => page.getByRole('heading', { name, exact: true })
const posted = (page, text) => page.getByText(text, { exact: true })

try {
  const stack = localStack()
  process.env.VITE_SUPABASE_URL = stack.url
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = stack.key
  // A separate port and cache leave any running development server alone.
  server = await createServer({
    root, mode: 'localstack', logLevel: 'error', cacheDir: 'node_modules/.vite-browser-test',
    server: { port: 5181, strictPort: false },
  })
  await server.listen()
  const app = server.resolvedUrls.local[0]
  browser = await chromium.launch({ executablePath: process.env.DAILY_BREAD_TEST_BROWSER_PATH || undefined })
  console.log(`Testing ${app} against ${stack.url}.`)

  const { page: owner, account: ownerAccount } = await signUp(app)
  assert.match(await owner.title(), /^\[Local\]/)
  await owner.getByLabel(/Group name/).fill(groupName)
  await owner.getByRole('button', { name: 'Create group', exact: true }).click()
  await owner.getByRole('link', { name: /Open group/ }).first().click()
  await heading(owner, groupName).waitFor()
  const groupUrl = owner.url()
  await postCheckIn(owner, ownerPost)
  await owner.reload()
  await posted(owner, ownerPost).waitFor()
  console.log('Passed sign-up, group creation and a check-in that survives reload.')

  await owner.getByRole('button', { name: 'Create new invite link' }).click()
  const invite = await owner.getByLabel('Invite link').inputValue()
  const { page: member, account: memberAccount } = await signUp(app)
  await member.goto(invite)
  await member.getByRole('button', { name: 'Join group', exact: true }).click()
  await heading(member, groupName).waitFor()
  await posted(member, ownerPost).waitFor()
  await postCheckIn(member, memberPost)
  console.log('Passed invitation, join, shared history and a second member’s check-in.')

  const weekly = owner.getByRole('region', { name: 'Weekly check-in' })
  await weekly.getByLabel('Group time zone').fill('America/Chicago')
  await weekly.getByRole('button', { name: 'Enable weekly check-ins' }).click()
  await weekly.getByText(/^Starts /).waitFor()
  const rename = owner.getByRole('form', { name: 'Rename group' })
  await rename.getByLabel(/Group name/).fill(renamed)
  await rename.getByRole('button', { name: 'Save group name' }).click()
  await heading(owner, renamed).waitFor()

  const returning = await signInAgain(groupUrl, ownerAccount)
  await heading(returning, renamed).waitFor()
  await posted(returning, ownerPost).waitFor()
  await posted(returning, memberPost).waitFor()
  await returning.getByRole('region', { name: 'Weekly check-in' }).getByText(/^Starts /).waitFor()
  console.log('Passed a new session reading the saved name, schedule and check-ins.')

  await member.reload()
  await member.getByRole('button', { name: 'Leave group', exact: true }).click()
  await member.getByRole('dialog').getByRole('button', { name: 'Leave this group' }).click()
  await member.getByRole('heading', { name: 'My groups' }).waitFor()
  const departed = await signInAgain(groupUrl, memberAccount)
  await heading(departed, 'Group not found').waitFor()
  await owner.reload()
  await posted(owner, memberPost).waitFor()
  console.log('Passed leaving: access ends and the group keeps the history.')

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
