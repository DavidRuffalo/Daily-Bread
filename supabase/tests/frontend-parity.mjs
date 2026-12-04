// Fails when the frontend's copies of backend rules drift from the database:
// widget compatibility and defaults, identity keys, error messages, and the
// name and arguments of every redesign RPC the app calls.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { createApi } from '../../src/lib/api/create.ts'
import { errorMessages, fieldMessages } from '../../src/lib/api/errors.ts'
import { checkInWidgetKeys, goalWidgetKeys, isGoalWidgetCompatible } from '../../src/lib/config/compatibility.ts'
import { defaultCheckInWidgets, defaultGoalWidgets } from '../../src/lib/config/defaults.ts'
import { groupConfig, newGroupDraft } from '../../src/lib/config/draft.ts'
import { changeGoal, newGoalDraft, serializeGoal, sourcesOf } from '../../src/lib/config/goalDraft.ts'
import { bannerKeys, defaultBannerKey, defaultIconKey, iconKeys } from '../../src/lib/identity.ts'
import { createDatabase, testId } from './helpers/database.mjs'

const firstRedesignMigration = '20261203000000'
const publicFunctions = `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'`

let legacy
const db = await createDatabase({
  beforeMigration: firstRedesignMigration,
  run: async (database) => {
    legacy = new Set((await database.query(publicFunctions)).rows.map((row) => row.proname))
  },
})
const value = async (sql, params) => (await db.query(sql, params)).rows[0].r

// Widget compatibility and defaults, over every goal shape ----------------------

assert.deepEqual(await value('select to_jsonb(private.goal_widget_keys()) as r'), [...goalWidgetKeys])

const rhythms = [null, 'daily', 'weekly', 'every_30_days', 'one_time']
const shapes = []
for (const kind of ['goal', 'linked_campaign', 'independent_campaign']) {
  for (const scope of ['shared', 'personal']) {
    for (const method of [null, 'complete', 'add', 'update']) {
      for (const participation of ['individual', 'collective', 'both']) {
        for (const rhythm of rhythms) {
          for (const collective_rhythm of rhythms) {
            shapes.push({ kind, scope, method, participation, rhythm, collective_rhythm })
          }
        }
      }
    }
  }
}
const { rows } = await db.query(`
  select s.n::integer as n,
    to_jsonb(array(select k.key from unnest(private.goal_widget_keys()) with ordinality as k(key, i)
      where private.goal_widget_compatible(s.shape, k.key) order by k.i)) as compatible,
    to_jsonb(private.default_goal_widgets(s.shape)) as defaults
  from jsonb_array_elements($1::jsonb) with ordinality as s(shape, n)
  order by s.n`, [JSON.stringify(shapes)])
assert.equal(rows.length, shapes.length)
rows.forEach((row, index) => {
  const shape = shapes[index]
  const label = JSON.stringify(shape)
  assert.deepEqual(goalWidgetKeys.filter((key) => isGoalWidgetCompatible(shape, key)), row.compatible, label)
  assert.deepEqual(defaultGoalWidgets(shape), row.defaults, label)
})

// Check-in widgets and identity -------------------------------------------------

const normalize = async (config) =>
  value('select private.normalize_group_settings($1::jsonb) as r', [JSON.stringify(config)])
const everyWidget = await normalize({ name: 'A', check_in: { widgets: [...checkInWidgetKeys].reverse() } })
assert.deepEqual(everyWidget.errors, [])
assert.deepEqual(everyWidget.config.check_in.widgets, [...checkInWidgetKeys])
const untouched = (await normalize({ name: 'A' })).config
assert.deepEqual(untouched.check_in.widgets, [...defaultCheckInWidgets])
assert.equal(untouched.icon_key, defaultIconKey)
assert.equal(untouched.banner_key, defaultBannerKey)
for (const icon_key of iconKeys) assert.deepEqual((await normalize({ name: 'A', icon_key })).errors, [], icon_key)
for (const banner_key of bannerKeys) {
  assert.deepEqual((await normalize({ name: 'A', banner_key })).errors, [], banner_key)
}

// Everything the goal editor can send is accepted -------------------------------

const source = { id: testId(90), name: 'Source', method: 'add', unit: 'miles' }
const drafts = []
for (const variant of ['shared', 'personal', 'sprint', 'challenge']) {
  for (const method of variant === 'sprint' ? [''] : variant === 'challenge' ? ['complete', 'add'] : ['complete', 'add', 'update']) {
    for (const participation of ['individual', 'collective', 'both']) {
      for (const rhythm of rhythms.slice(1)) {
        for (const collectiveRhythm of rhythms.slice(1)) {
          let draft = newGoalDraft(testId(91), variant, source.id)
          // Fill every field, so ones that do not apply must be left out.
          draft = changeGoal(draft, { name: 'Shape', ...(method && { method }) }, [source])
          draft = changeGoal(draft, {
            participation, rhythm, collectiveRhythm, personalized: true, unit: 'miles', direction: 'increase',
            target: '3', collectiveTarget: '20', responseMode: 'optional', responsePrompt: 'How?',
            deadlineDate: '2099-01-01',
          }, [source])
          draft = changeGoal(draft, { widgets: [...goalWidgetKeys] }, [source])
          drafts.push(draft)
        }
      }
    }
  }
}
const checked = await db.query(`
  select s.n::integer as n, private.normalize_goal_definition(
    s.d, case when s.d ->> 'kind' = 'linked_campaign' then $2::jsonb end) -> 'errors' as errors
  from jsonb_array_elements($1::jsonb) with ordinality as s(d, n) order by s.n`, [
  JSON.stringify(drafts.map((draft) => serializeGoal(draft, [source]))),
  JSON.stringify({ method: source.method, unit: source.unit }),
])
checked.rows.forEach((row, index) => assert.deepEqual(row.errors, [], JSON.stringify(drafts[index])))

const full = newGroupDraft(testId(92))
Object.assign(full, { name: 'Full', personalGoalsAllowed: true })
Object.assign(full.checkIn, { schedule: 'weekdays', weekdayMask: 5, mode: 'guided', question: 'What helped?', widgets: [...checkInWidgetKeys] })
const first = changeGoal(newGoalDraft(testId(93), 'shared'), { name: 'Miles', method: 'add', unit: 'miles', target: '5' }, [])
const second = changeGoal(newGoalDraft(testId(94), 'sprint', first.id), { name: 'Push', collectiveTarget: '30' }, sourcesOf([first]))
Object.assign(full, { goals: [second, first], featuredGoalId: first.id })
for (const draft of [{ ...newGroupDraft(testId(95)), name: 'Just a name' }, full]) {
  const config = JSON.parse(JSON.stringify(groupConfig(draft, 'America/Chicago')))
  const result = await value('select private.normalize_group_config($1::jsonb) as r', [JSON.stringify(config)])
  assert.deepEqual(result.errors, [], draft.name)
}

// Every error the redesign can raise has a message ------------------------------

const migrationDirectory = new URL('../migrations/', import.meta.url)
const sources = await Promise.all((await readdir(migrationDirectory))
  .filter((name) => name >= firstRedesignMigration)
  .map((name) => readFile(new URL(name, migrationDirectory), 'utf8')))
const sql = sources.join('\n')
const matches = (pattern) => [...new Set([...sql.matchAll(pattern)].map((match) => match[1]))].sort()
const detailKeys = matches(/detail = '([a-z_]+)'/g)
// The literal code after a field path, and the ones written straight into JSON.
const fieldCodes = matches(/(?:config_error\([^,;]*,|'code',)\s*'([a-z_]+)/g)
assert.ok(detailKeys.length > 30 && fieldCodes.length > 8, 'the error scan found too little')
assert.deepEqual(detailKeys.filter((key) => !errorMessages[key]), [], 'detail keys without a message')
assert.deepEqual(fieldCodes.filter((code) => !fieldMessages[code]), [], 'field codes without a message')

// Every RPC, called with the app's own wrappers as a signed-in member ------------

const redesign = (await db.query(publicFunctions)).rows
  .map((row) => row.proname).filter((name) => !legacy.has(name)).sort()
const signatures = new Map((await db.query(`
  select p.proname, p.proretset, p.proargnames as names,
    array(select format_type(t.oid, null) from unnest(p.proargtypes::oid[]) with ordinality as a(oid, i)
      join pg_type t on t.oid = a.oid order by a.i) as types
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'`)).rows.map((row) => [row.proname, row]))

const called = new Set()
let caller
async function transport(name, args) {
  called.add(name)
  const { names, types } = signatures.get(name)
  const params = []
  const list = Object.entries(args).map(([argument, input]) => {
    const position = (names ?? []).indexOf(argument)
    assert.ok(position >= 0, `${name} has no argument ${argument}`)
    const type = types[position]
    params.push(input === null ? null : type === 'jsonb' ? JSON.stringify(input)
      : Array.isArray(input) ? `{${input.join(',')}}` : String(input))
    return `${argument} => $${params.length}::${type}`
  })
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [caller])
  await db.exec('set role authenticated')
  try {
    const invoke = `public.${name}(${list.join(', ')})`
    const data = signatures.get(name).proretset
      ? (await db.query(`select * from ${invoke}`, params)).rows
      : await value(`select ${invoke} as r`, params)
    return { data, error: null, status: 200 }
  } catch (error) {
    const status = { 42501: 403, PT409: 409, 22023: 400 }[error.code] ?? 400
    return { data: null, status, error: { code: error.code, details: error.detail, hint: error.hint } }
  } finally {
    await db.exec('reset role')
  }
}

const api = createApi(transport)
async function ok(promise) {
  const result = await promise
  assert.ok(result.ok, JSON.stringify(result.error))
  return result.data
}

const [owner, outsider, group, goal, sprint] = [1, 2, 10, 20, 21].map(testId)
await db.query('insert into auth.users (id) values ($1), ($2)', [owner, outsider])
caller = owner
const config = { name: 'Parity', time_zone: 'America/Chicago', personal_goals_allowed: true }
assert.equal((await ok(api.validateGroupConfig({ config }))).valid, true)
await ok(api.createGroupWithConfig({ group_id: group, config }))
let settings = await ok(api.getGroupConfig({ group_id: group }))
settings = await ok(api.updateGroupSettings({
  group_id: group, expected_revision: settings.config_revision, patch: { description: 'Checked' },
}))
const page = await ok(api.getGroupPage({ group_id: group }))
await ok(api.getMyGroupsOverview())
const routine = await ok(api.getTodayRoutine({ time_zone_hint: 'UTC' }))
assert.equal((await ok(api.setTodayHabit({ expected_day: routine.day, habit_key: 'read', is_completed: true }))).day, routine.day)
assert.equal((await ok(api.getScriptureChallenge())).joined_on, null)
assert.equal((await ok(api.setScriptureChallenge({ expected_day: routine.day, joined: true }))).completed_days, 1)
await ok(api.checkIn({ group_id: group, request_id: randomUUID(), expected_period_date: page.check_in.period.date }))
const roster = await ok(api.listGroupMembersForOwner({ target_group_id: group, page_offset: 0, page_limit: 21 }))
assert.equal(roster[0].is_you, true)
assert.equal(await ok(api.removeGroupMember({ target_group_id: group, target_member_id: outsider, expected_joined_at: new Date().toISOString() })), false)
const entries = await ok(api.getGroupCheckInEntries({ target_group_id: group, entry_filter: 'mine', before_time: null, before_key: null, page_size: 21 }))
assert.equal(entries[0].status, 'checked_in')
await ok(api.getCheckInHistory({ group_id: group, from_date: page.today, to_date: page.today }))
const post = await ok(api.createPost({ group_id: group, request_id: randomUUID(), body: 'Hello', parent_id: null }))
await ok(api.setReaction({ post_id: post.id, kind: 'encourage', active: true }))
await ok(api.pinPost({ post_id: post.id }))
await ok(api.unpinPost({ group_id: group }))
await ok(api.getCommunityFeed({ group_id: group, before_created_at: post.created_at, before_id: post.id, page_size: 5 }))
const prayer = await ok(api.postGroupPrayerRequest({ target_group_id: group, request_id: randomUUID(), request_body: 'Pray for my interview.' }))
const prayers = await ok(api.getGroupPrayerRequests({ target_group_id: group }))
assert.equal(prayers[0].id, prayer.id)
assert.equal(prayers[0].body, prayer.body)
assert.deepEqual(await ok(api.setGroupPrayerResponse({ target_request_id: prayer.id, active: true })), { prayed: true, prayer_count: 1 })
assert.equal(prayers[0].mine, true)
const prayerUpdate = await ok(api.postGroupPrayerUpdate({
  target_request_id: prayer.id, update_id: randomUUID(), update_body: 'The interview went well.',
}))
assert.equal(prayerUpdate.body, 'The interview went well.')
const answeredPrayer = await ok(api.setGroupPrayerAnswered({ target_request_id: prayer.id, answered: true }))
assert.ok(answeredPrayer.answered_at)
assert.equal(await ok(api.withdrawGroupPrayerRequest({ target_request_id: prayer.id })), true)
assert.deepEqual(await ok(api.getGroupPrayerRequests({ target_group_id: group })), [])
await ok(api.saveGoal({
  goal_id: goal, group_id: group, expected_revision: null,
  definition: { name: 'Pages', method: 'add', unit: 'pages', rhythm: 'weekly', target: 10, personalized: true },
}))
await ok(api.saveGoal({
  goal_id: sprint, group_id: group, expected_revision: null,
  definition: { name: 'Sprint', kind: 'linked_campaign', source_goal_id: goal, collective_target: 50 },
}))
await ok(api.arrangeGoals({
  group_id: group, expected_revision: settings.config_revision, ordered_goal_ids: [sprint, goal], featured_goal_id: goal,
}))
await ok(api.setMyGoalTarget({ goal_id: goal, target: 8 }))
const recorded = await ok(api.recordGoalActivity({
  goal_id: goal, request_id: randomUUID(), expected_local_date: page.today, kind: 'add', amount: 2.5,
}))
await ok(api.voidGoalActivity({ activity_id: recorded.activity.id }))
const history = await ok(api.getGoalHistory({ goal_id: goal, user_id: owner, from_date: page.today, to_date: page.today }))
assert.equal(history.members[0].member_id, owner)
await ok(api.archiveGoal({ goal_id: sprint, expected_revision: 1 }))
assert.equal((await ok(api.listArchivedGoals({ group_id: group }))).length, 1)

assert.deepEqual([...called].sort(), redesign, 'the app and the database list different redesign RPCs')

caller = outsider
const refused = await api.getGroupPage({ group_id: group })
assert.equal(refused.ok, false)
assert.equal(refused.error.kind, 'forbidden')

await db.close()
console.log(`Passed frontend parity: ${shapes.length} goal shapes, ${drafts.length} editor drafts, ${detailKeys.length + fieldCodes.length} `
  + `error codes, ${called.size} RPCs.`)
