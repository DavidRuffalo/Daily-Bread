import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { setTimeout } from 'node:timers/promises'
import pg from 'pg'

const { Client } = pg
const supabase = new URL('../', import.meta.url)
const owner = 'dd00000e-0000-4000-8000-000000000001'
const member = 'dd00000e-0000-4000-8000-000000000002'
const group = 'dd00000e-0000-4000-8000-000000000010'
const request = 'dd00000e-0000-4000-8000-000000000020'
const otherRequest = 'dd00000e-0000-4000-8000-000000000021'
const retryRequest = 'dd00000e-0000-4000-8000-000000000022'
const existingQuestion = 'Share how you are doing with your goals.'
const updatedQuestion = 'What made a difference this week?'

const connectionString = process.env.DAILY_BREAD_TEST_DATABASE_URL
const databaseUrl = connectionString && new URL(connectionString)
if (!databaseUrl || databaseUrl.protocol !== 'postgresql:' || databaseUrl.hostname !== '127.0.0.1'
    || databaseUrl.search || databaseUrl.hash) {
  throw new Error('Set DAILY_BREAD_TEST_DATABASE_URL to a disposable PostgreSQL database on 127.0.0.1.')
}

const admin = new Client({ connectionString, connectionTimeoutMillis: 3000 })
const first = new Client({ connectionString, connectionTimeoutMillis: 3000 })
const second = new Client({ connectionString, connectionTimeoutMillis: 3000 })

async function apply(file) {
  await admin.query(await readFile(new URL(file, supabase), 'utf8'))
}

async function asMember(client, userId) {
  await client.query('begin')
  await client.query("set local role authenticated; set local statement_timeout = '15s'")
  await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId])
}

async function submit(client, id, opensAt, prompt = existingQuestion) {
  const { rows } = await client.query(
    'select public.submit_weekly_check_in($1, $2, $3, $4, $5, $6) as answer',
    [group, id, opensAt, prompt, 'on_track', 'Fixture answer'],
  )
  return rows[0].answer
}

async function waitForBlocking() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const { rows } = await admin.query('select $1 = any(pg_blocking_pids($2)) as blocked',
      [first.processID, second.processID])
    if (rows[0].blocked) return
    await setTimeout(25)
  }
  throw new Error('Expected the second database connection to wait on the first transaction.')
}

async function finishRace(operation) {
  const pending = operation().then(value => ({ value }), error => ({ error }))
  try {
    await waitForBlocking()
    await first.query('commit')
    return await pending
  } catch (error) {
    await first.query('rollback')
    await pending
    throw error
  } finally {
    await second.query('rollback')
  }
}

try {
  await admin.connect()
  const { rows: [encoding] } = await admin.query('show server_encoding')
  assert.equal(encoding.server_encoding, 'UTF8', 'Initialize the disposable database with UTF8 encoding.')
  const { rows: [database] } = await admin.query(`
    select to_regnamespace('auth') is null
      and to_regclass('public.groups') is null
      and to_regclass('public.check_ins') is null
      and not exists (select 1 from pg_roles where rolname in ('anon', 'authenticated')) as empty
  `)
  assert.ok(database.empty, 'Use a fresh disposable PostgreSQL instance.')
  await apply('tests/auth_fixture.sql')
  const migrations = (await readdir(new URL('migrations/', supabase)))
    .filter(name => name.endsWith('.sql')).sort()
  const scheduleIndex = migrations.indexOf('20261202010000_create_weekly_check_in_schedules.sql')
  assert.ok(scheduleIndex > 0)
  for (const name of migrations.slice(0, scheduleIndex)) await apply('migrations/' + name)

  await admin.query('insert into auth.users (id) values ($1), ($2)', [owner, member])
  await admin.query("select set_config('request.jwt.claim.sub', $1, false)", [owner])
  await admin.query("select public.create_group('Concurrency fixture', $1)", [group])
  await admin.query("insert into public.group_members (group_id, user_id, role) values ($1, $2, 'member')", [group, member])
  await admin.query("select public.submit_check_in($1, $2, 'on_track', 'Legacy ad hoc')",
    [group, 'dd00000e-0000-4000-8000-000000000030'])
  for (const name of migrations.slice(scheduleIndex)) await apply('migrations/' + name)
  await admin.query(`
    insert into public.group_weekly_check_in_schedules (group_id, time_zone, revision, starts_at)
    values ($1, 'UTC', 1, '2000-01-03T00:00:00Z')
  `, [group])
  const { rows: [{ opening }] } = await admin.query(
    "select public.get_weekly_check_in($1)->'period'->>'opens_at' as opening", [group],
  )
  assert.ok(opening)
  await Promise.all([first.connect(), second.connect()])

  await asMember(first, owner)
  await asMember(second, owner)
  const saved = await submit(first, request, opening)
  const duplicate = await finishRace(() => submit(second, otherRequest, opening))
  assert.equal(duplicate.error?.code, 'PT409')
  assert.equal(duplicate.error?.detail, 'weekly_already_submitted')
  assert.equal(saved.id, request)

  await asMember(first, member)
  await asMember(second, member)
  const memberAnswer = await submit(first, retryRequest, opening)
  const retry = await finishRace(() => submit(second, retryRequest, opening))
  assert.ifError(retry.error)
  assert.deepEqual(retry.value, memberAnswer)

  await asMember(first, owner)
  await asMember(second, owner)
  await first.query('select public.set_check_in_prompt($1, $2)', [group, updatedQuestion])
  const pause = await finishRace(() => second.query(
    "select public.set_weekly_check_in_schedule($1, 'pause', 1) as schedule", [group],
  ))
  assert.ifError(pause.error)
  assert.equal(pause.value.rows[0].schedule.prompt, updatedQuestion)
  assert.equal(pause.value.rows[0].schedule.state, 'submitted')


  await asMember(first, owner)
  await asMember(second, owner)
  await first.query("select public.set_weekly_check_in_schedule($1, 'pause', 1)", [group])
  const stale = await finishRace(() => second.query(
    "select public.set_weekly_check_in_schedule($1, 'pause', 1)", [group],
  ))
  assert.equal(stale.error?.code, 'PT409')
  assert.equal(stale.error?.detail, 'weekly_schedule_changed')

  const { rows: [{ adHoc, weekly }] } = await admin.query(`
    select count(*) filter (where weekly_opens_at is null)::int as "adHoc",
      count(*) filter (where weekly_opens_at is not null)::int as weekly
    from public.check_ins
  `)
  assert.equal(adHoc, 1, 'legacy ad hoc record survives the upgrade')
  assert.equal(weekly, 2, 'there is one weekly answer per participating member')
  console.log('Passed concurrent weekly submissions, exact retries, and concurrent schedule edits.')

  const { rows: [{ joinedAt }] } = await admin.query(
    'select joined_at::text as "joinedAt" from public.group_members where group_id = $1 and user_id = $2',
    [group, member],
  )
  const beforeRemoval = 'dd00000e-0000-4000-8000-000000000040'
  const afterRemoval = 'dd00000e-0000-4000-8000-000000000041'
  const remove = (client) => client.query('select public.remove_group_member($1, $2, $3) as removed', [group, member, joinedAt])
  const post = (client, id) => client.query(
    "select public.submit_check_in($1, $2, 'on_track', 'Concurrent membership fixture')",
    [group, id],
  )

  await asMember(first, member)
  await asMember(second, owner)
  await post(first, beforeRemoval)
  const waitingRemoval = await finishRace(() => remove(second))
  assert.ifError(waitingRemoval.error)
  assert.equal(waitingRemoval.value.rows[0].removed, true)

  await asMember(first, owner)
  await asMember(second, member)
  assert.equal((await remove(first)).rows[0].removed, true)
  const waitingPost = await finishRace(() => post(second, afterRemoval))
  assert.equal(waitingPost.error?.code, '42501', 'a post that waits for a removal must recheck membership')
  const savedPosts = await admin.query(
    'select id from public.check_ins where id in ($1, $2)',
    [beforeRemoval, afterRemoval],
  )
  assert.deepEqual(savedPosts.rows, [{ id: beforeRemoval }], 'only the pre-removal post is saved')
  console.log('Passed concurrent member removal and posting in both lock orders.')

  const { rows: [{ routineDay }] } = await admin.query(
    "select public.get_today_routine('UTC')->>'day' as \"routineDay\"",
  )
  const setHabit = (client, habit) => client.query(
    'select public.set_today_habit($1, $2, true) as routine',
    [routineDay, habit],
  )
  await asMember(first, owner)
  await asMember(second, owner)
  await setHabit(first, 'read')
  const secondHabit = await finishRace(() => setHabit(second, 'pray'))
  assert.ifError(secondHabit.error)
  assert.deepEqual(secondHabit.value.rows[0].routine.days.at(-1).habits, ['pray', 'read'])
  console.log('Passed concurrent Today writes with a snapshot that includes both habits.')

  const joinChallenge = (client) => client.query(
    'select public.set_scripture_challenge($1, true) as challenge', [routineDay],
  )
  await asMember(first, owner)
  await asMember(second, owner)
  const enrollment = (await joinChallenge(first)).rows[0].challenge
  const repeatedJoin = await finishRace(() => joinChallenge(second))
  assert.ifError(repeatedJoin.error)
  assert.deepEqual(repeatedJoin.value.rows[0].challenge, enrollment)
  assert.deepEqual(enrollment, { joined_on: routineDay, completed_days: 1 })
  console.log('Passed concurrent Scripture challenge enrollment with one start date.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await Promise.allSettled([first.end(), second.end(), admin.end()])
}
