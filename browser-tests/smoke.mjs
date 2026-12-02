import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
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

async function useFixture(context, appOrigin, { joined = true } = {}) {
  const requests = { joins: 0, posts: 0 }
  const posts = []
  const errors = []
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === appOrigin) return route.continue()
    if (url.origin !== mockOrigin) {
      errors.push('Unexpected request to ' + url.hostname)
      return route.abort()
    }

    let data
    const endpoint = url.pathname.split('/').at(-1)
    switch (endpoint) {
      case 'token':
        data = authSession()
        break
      case 'user':
        data = account
        break
      case 'groups':
        data = url.searchParams.get('select') === 'check_in_prompt'
          ? { check_in_prompt: question }
          : joined ? [group] : []
        break
      case 'check_ins':
        data = posts
        break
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
      'access-control-expose-headers': 'Content-Range',
      'content-range': posts.length ? '0-' + (posts.length - 1) + '/' + posts.length : '*/0',
    } })
  })
  return { requests, errors }
}

async function signIn(page) {
  await page.getByLabel('Email').fill(account.email)
  await page.getByLabel('Password').fill('fixture-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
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
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'MAIN')
    await page.getByRole('button', { name: /sign in/i }).last().click()
    await signIn(page)
    await page.locator('#check-in-form').getByText(question).waitFor()
    assert.equal(page.url(), groupUrl)
    assert.deepEqual(errors, [])
    console.log('Passed return to the group after the password screen detour.')
  } finally {
    await direct.close()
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
    await page.getByLabel(/^New password/).fill('fixture-new-password')
    await page.getByLabel(/^Confirm new password/).fill('fixture-new-password')
    await page.getByRole('button', { name: 'Update password' }).click()
    await page.getByRole('button', { name: 'Continue to Daily Bread' }).click()
    await page.getByRole('heading', { name: 'My groups' }).waitFor()
    assert.deepEqual(errors, [])
    console.log('Passed recovery callback, reload, and password update with fixtures.')
  } finally {
    await recovery.close()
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

    await form.getByRole('combobox').click()
    await page.getByRole('option', { name: 'On track' }).click()
    await form.getByLabel('Your update').fill('Fixture browser smoke check-in')
    await form.getByRole('button', { name: 'Post check-in' }).click()
    await page.getByText('Check-in posted.').waitFor()
    await page.getByText('Fixture browser smoke check-in', { exact: true }).waitFor()
    assert.equal(requests.posts, 1)
    assert.deepEqual(errors, [])
    console.log('Passed mobile invite, sign-in, join, and member posting.')
  } finally {
    await mobile.close()
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await browser?.close()
  if (server) await new Promise((resolve) => server.httpServer.close(resolve))
  if (relative(temporaryRoot, output).startsWith('daily-bread-browser-')) {
    await rm(output, { recursive: true, force: true })
  }
}
