// Spot checks; supabase/tests/frontend-parity.mjs compares every shape with SQL.
import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultGoalWidgets } from '../../src/lib/config/defaults.ts'
import { toBannerKey, toIconKey } from '../../src/lib/identity.ts'

test('default widgets follow the method', () => {
  const shared = { kind: 'goal', scope: 'shared', participation: 'individual' } as const
  assert.deepEqual(defaultGoalWidgets({ ...shared, method: 'complete', rhythm: 'daily' }), ['completion_calendar'])
  assert.deepEqual(defaultGoalWidgets({ ...shared, method: 'add', rhythm: 'weekly' }), ['accomplishments_group'])
  assert.deepEqual(defaultGoalWidgets({ ...shared, method: 'update', rhythm: 'one_time' }), ['measurement_history'])
  assert.deepEqual(defaultGoalWidgets({
    kind: 'linked_campaign', scope: 'shared', participation: 'collective', method: 'add',
    collective_rhythm: 'one_time',
  }), [])
})

test('an unknown identity key shows the default', () => {
  assert.equal(toIconKey('bird'), 'bird')
  assert.equal(toIconKey('not-an-icon'), 'sprout')
  assert.equal(toBannerKey('constructor'), 'default')
})
