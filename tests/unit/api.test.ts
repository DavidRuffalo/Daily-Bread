// How failures are classified: a retry must be safe and nothing typed is lost.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { createApi } from '../../src/lib/api/create.ts'
import { needsNewRequestId, toAppError } from '../../src/lib/api/errors.ts'
import { refusals } from '../support/fixtures.ts'

const read = (name: string) => toAppError(refusals[name].error, refusals[name].status)
const post = { group_id: 'group', request_id: 'request', body: 'Kept', parent_id: null }

// The real client with a stubbed network, so its own error shapes are tested.
function apiOver(fetch: typeof globalThis.fetch) {
  const client = createClient('http://127.0.0.1:1', 'sb_publishable_test', {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch },
  })
  return createApi((name, args) => client.rpc(name, args))
}

async function failure(fetch: typeof globalThis.fetch) {
  const result = await apiOver(fetch).createPost(post)
  assert.equal(result.ok, false)
  return result.error
}

test('a lost connection is uncertain and retries the same request', async () => {
  const error = await failure(async () => { throw new TypeError('Failed to fetch') })
  assert.equal(error.kind, 'uncertain')
  assert.equal(needsNewRequestId(error), false)
})

test('an aborted request and gateway failures are uncertain', async () => {
  const aborted = await failure(async () => { throw new DOMException('Aborted', 'AbortError') })
  assert.equal(aborted.kind, 'uncertain')
  for (const status of [500, 502, 503, 504]) {
    const error = await failure(async () => new Response('<html>Bad gateway</html>', { status }))
    assert.equal(error.kind, 'uncertain', String(status))
  }
  const unreadable = await failure(async () => new Response('Sign in to this network', { status: 200 }))
  assert.equal(unreadable.kind, 'uncertain')
})

test('a successful write returns its data', async () => {
  const result = await apiOver(async () => Response.json({ id: 'request' })).createPost(post)
  assert.deepEqual(result, { ok: true, data: { id: 'request' } })
})

test('a transport that throws still returns a result', async () => {
  const result = await createApi(() => { throw new Error('offline') }).unpinPost({ group_id: 'group' })
  assert.equal(result.ok, false)
  assert.equal(result.error.kind, 'uncertain')
})

test('database refusals keep their key and fields', () => {
  assert.deepEqual([read('config_changed').kind, read('config_changed').key], ['conflict', 'config_changed'])
  assert.equal(read('forbidden').kind, 'forbidden')
  assert.equal(read('response_required').key, 'response_required')
  // An edit sends its field list as the hint, creation as the detail.
  assert.deepEqual(read('invalid_goal').fields[0], { path: 'method', code: 'required' })
  assert.deepEqual(read('invalid_group').fields, [{ path: 'name', code: 'invalid_length' }])
  assert.equal(read('invalid_group').key, 'invalid_length')
})

test('only a spent or outdated request takes a new id', () => {
  assert.equal(needsNewRequestId(read('date_changed')), true)
  assert.equal(needsNewRequestId(read('prompt_changed')), false)
  assert.equal(needsNewRequestId(read('already_completed')), false)
  assert.equal(needsNewRequestId(toAppError({ code: 'PT409', details: 'request_reused' }, 409)), true)
})

test('an expired session is not reported as missing membership', () => {
  assert.equal(toAppError({ code: 'PGRST301' }, 401).kind, 'signed_out')
  assert.equal(toAppError({ code: '42501' }, 401).kind, 'signed_out')
  assert.equal(toAppError({ code: '42501' }, 403).kind, 'forbidden')
})
