// Exercises the redesign RPCs through the local Supabase Auth and REST APIs.
// The address and key come from the running local stack, never from .env files.
// It creates throwaway accounts; `npm run db:reset` removes them.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { localStack } from '../../scripts/local-stack.mjs'

const stack = localStack()
const base = new URL(stack.url)
const key = stack.key

async function request(path, { token, body } = {}) {
  const response = await fetch(new URL(path, base), {
    method: body ? 'POST' : 'GET',
    headers: {
      apikey: key, 'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, data: text ? JSON.parse(text) : null }
}

async function rpc(user, name, body = {}) {
  const { status, data } = await request(`/rest/v1/rpc/${name}`, { token: user.token, body })
  assert.ok(status < 300, `${name} failed with ${status}: ${JSON.stringify(data)}`)
  return data
}

async function refused(user, path, body, expectedStatus, expectedCode) {
  const { status, data } = await request(path, { token: user?.token, body })
  assert.equal(status, expectedStatus, `${path}: ${status} ${JSON.stringify(data)}`)
  if (expectedCode) assert.equal(data.code, expectedCode, path)
  return data
}

async function signUp() {
  const { status, data } = await request('/auth/v1/signup', {
    body: { email: `smoke-${randomUUID()}@example.com`, password: `Smoke-${randomUUID()}` },
  })
  assert.ok(status < 300 && data.access_token, `sign-up failed with ${status}: ${data?.msg ?? ''}`)
  return { token: data.access_token }
}

const owner = await signUp()
const member = await signUp()
const outsider = await signUp()
const groupId = randomUUID()

const created = await rpc(owner, 'create_group_with_config', {
  group_id: groupId, config: { name: 'API smoke', time_zone: 'America/Denver' },
})
assert.equal(created.time_zone, 'America/Denver')
const [invite] = await rpc(owner, 'create_group_invite', { target_group_id: groupId })
await rpc(member, 'join_group_by_invite', { invite_token: invite.token })

let page = await rpc(member, 'get_group_page', { group_id: groupId })
assert.equal(page.check_in.mode, 'quick')
const postId = randomUUID()
await rpc(member, 'create_post', { group_id: groupId, request_id: postId, body: 'Hello from the API' })
const checkedIn = await rpc(member, 'check_in', {
  group_id: groupId, request_id: randomUUID(), expected_period_date: page.check_in.period.date,
})
assert.equal(checkedIn.source, 'post')
await rpc(owner, 'create_post', {
  group_id: groupId, request_id: randomUUID(), body: 'Welcome', parent_id: postId,
})
assert.equal((await rpc(owner, 'set_reaction', { post_id: postId, kind: 'encourage', active: true })).count, 1)
await rpc(owner, 'pin_post', { post_id: postId })

const config = await rpc(owner, 'get_group_config', { group_id: groupId })
const saved = await rpc(owner, 'update_group_settings', {
  group_id: groupId, expected_revision: config.config_revision,
  patch: { check_in: { mode: 'guided', question: 'What did you learn?' } },
})
assert.equal(saved.check_in.pending.mode, 'guided')
const conflict = await refused(owner, '/rest/v1/rpc/update_group_settings',
  { group_id: groupId, expected_revision: config.config_revision, patch: { name: 'Stale' } }, 409, 'PT409')
assert.equal(conflict.details, 'config_changed')

// The current application's check-in still works and appears beside new posts.
await rpc(member, 'submit_check_in', {
  target_group_id: groupId, check_in_id: randomUUID(), check_in_status: 'on_track',
  check_in_note: 'From the current app',
})
const feed = await rpc(member, 'get_community_feed', { group_id: groupId })
assert.deepEqual(feed.items.map(item => item.type), ['legacy_check_in', 'post'])
assert.equal(feed.items[1].replies.length, 1)

page = await rpc(member, 'get_group_page', { group_id: groupId })
assert.equal(page.pin.post.id, postId)
assert.equal(page.check_in.me.credited, true)
assert.equal(page.check_in.widgets.participation_current.members.length, 2)
assert.equal((await rpc(member, 'get_my_groups_overview'))[0].group_id, groupId)

// Authorization through the API, with Supabase's own default grants in place.
await refused(outsider, '/rest/v1/rpc/get_group_page', { group_id: groupId }, 403, '42501')
await refused(member, '/rest/v1/rpc/get_group_config', { group_id: groupId }, 403, '42501')
await refused(null, '/rest/v1/rpc/get_group_page', { group_id: groupId }, 401, '42501')
for (const table of ['group_membership_spans', 'group_check_in_versions', 'check_in_credits',
  'community_posts', 'community_reactions', 'community_pins']) {
  await refused(member, `/rest/v1/${table}?select=*`, undefined, 403, '42501')
  await refused(null, `/rest/v1/${table}?select=*`, undefined, 401, '42501')
}
await refused(member, '/rest/v1/rpc/create_post_at',
  { target_group_id: groupId, request_id: randomUUID(), body: 'Backdated', parent_id: null }, 404)

console.log(`Passed the local API smoke test against ${base.origin}.`)
