// Races for the redesign RPCs (TD-02 section 12), run by run-concurrency.mjs.
import assert from 'node:assert/strict'
import pg from 'pg'

const { Client } = pg
const QUESTION = 'What changed today?'

// A zone where it is currently about midday, so no race can straddle a period.
function middayZone() {
  const offset = 12 - new Date().getUTCHours()
  return offset === 0 ? 'UTC' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`
}

export async function runRedesignRaces({ connectionString, admin, first, second, asMember, waitForBlocking }) {
  const zone = middayZone()
  const { rows: [{ today }] } = await admin.query(
    'select private.local_date_of(clock_timestamp(), $1)::text as today', [zone])

  let serial = 0
  const nextId = () => `cc000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`

  async function newGroup({ guided = false } = {}) {
    const group = { id: nextId(), owner: nextId(), member: nextId() }
    await admin.query('insert into auth.users (id) values ($1), ($2)', [group.owner, group.member])
    await admin.query("select set_config('request.jwt.claim.sub', $1, false)", [group.owner])
    await admin.query('select public.create_group_with_config($1, $2)', [group.id, {
      name: 'Race fixture', time_zone: zone,
      check_in: guided ? { mode: 'guided', question: QUESTION } : {},
    }])
    await admin.query("insert into public.group_members (group_id, user_id, role) values ($1, $2, 'member')",
      [group.id, group.member])
    return group
  }

  const call = async (client, sql, values) => (await client.query(`select ${sql} as result`, values)).rows[0].result
  const checkIn = (group, id, answer = null) => client => call(client,
    'public.check_in($1, $2, $3, $4, $5)', [group.id, id, today, answer, answer && QUESTION])
  const post = (group, id, body = 'A post') => client => call(client,
    'public.create_post($1, $2, $3)', [group.id, id, body])
  const save = (group, revision, patch) => client => call(client,
    'public.update_group_settings($1, $2, $3)', [group.id, revision, patch])
  const leave = group => async client => {
    const { rows: [membership] } = await client.query(
      'select joined_at::text as joined from public.group_members where group_id = $1 and user_id = auth.uid()',
      [group.id])
    return call(client, 'public.leave_group($1, $2)', [group.id, membership.joined])
  }
  const pin = postId => client => call(client, 'public.pin_post($1)', [postId])
  const rename = (group, name, expected) => client => call(client,
    'public.rename_group($1, $2, $3)', [group.id, name, expected])

  // The second call must wait for the first transaction, then finish.
  async function race(firstUser, firstCall, secondUser, secondCall) {
    await asMember(first, firstUser)
    await asMember(second, secondUser)
    let pending
    try {
      const a = await firstCall(first)
      pending = secondCall(second).then(value => ({ value }), error => ({ error }))
      await waitForBlocking()
      await first.query('commit')
      const b = await pending
      await second.query(b.error ? 'rollback' : 'commit')
      assert.notEqual(b.error?.code, '40P01', 'deadlock')
      return { a, b }
    } catch (error) {
      await first.query('rollback')
      await pending
      await second.query('rollback')
      throw error
    }
  }

  const count = async (table, group, where = 'true') => Number((await admin.query(
    `select count(*) from public.${table} where group_id = $1 and ${where}`, [group.id])).rows[0].count)
  const groupRow = async group => (await admin.query(
    'select name, description, config_revision from public.groups where id = $1', [group.id])).rows[0]

  // Two direct check-ins, and the same request twice.
  let group = await newGroup()
  let outcome = await race(group.member, checkIn(group, nextId()), group.member, checkIn(group, nextId()))
  assert.ifError(outcome.b.error)
  assert.equal(outcome.b.value.credited, true)
  assert.equal(await count('check_in_credits', group), 1)
  group = await newGroup()
  let request = nextId()
  outcome = await race(group.member, checkIn(group, request), group.member, checkIn(group, request))
  assert.ifError(outcome.b.error)
  assert.equal(await count('check_in_credits', group), 1)

  // A check-in against a post, in both orders: the first committer earns the credit.
  for (const postFirst of [false, true]) {
    group = await newGroup()
    const calls = [checkIn(group, nextId()), post(group, nextId())]
    if (postFirst) calls.reverse()
    outcome = await race(group.member, calls[0], group.member, calls[1])
    assert.ifError(outcome.b.error)
    assert.equal(await count('check_in_credits', group, `source = '${postFirst ? 'post' : 'check_in'}'`), 1)
  }

  // Guided answers: one post per period, and a concurrent retry returns it.
  group = await newGroup({ guided: true })
  outcome = await race(group.member, checkIn(group, nextId(), 'First'), group.member, checkIn(group, nextId(), 'Second'))
  assert.equal(outcome.b.error?.detail, 'already_answered')
  assert.equal(await count('community_posts', group), 1)
  group = await newGroup({ guided: true })
  request = nextId()
  outcome = await race(group.member, checkIn(group, request, 'Same'), group.member, checkIn(group, request, 'Same'))
  assert.ifError(outcome.b.error)
  assert.equal(outcome.b.value.answer.id, request)
  group = await newGroup({ guided: true })
  request = nextId()
  outcome = await race(group.member, checkIn(group, request, 'Mine'), group.member, checkIn(group, request, 'Other'))
  assert.equal(outcome.b.error?.detail, 'request_reused')

  // Concurrent retries of one post and of one reaction.
  group = await newGroup()
  request = nextId()
  outcome = await race(group.member, post(group, request), group.member, post(group, request))
  assert.ifError(outcome.b.error)
  assert.equal(outcome.b.value.id, request)
  const react = client => call(client, "public.set_reaction($1, 'encourage', true)", [request])
  outcome = await race(group.owner, react, group.owner, react)
  assert.ifError(outcome.b.error)
  assert.equal(outcome.b.value.count, 1)

  // Leaving during a write: the write is kept if it commits first, refused otherwise.
  for (const write of [checkIn, post]) {
    group = await newGroup()
    outcome = await race(group.member, write(group, nextId()), group.member, leave(group))
    assert.ifError(outcome.b.error)
    assert.equal(await count('check_in_credits', group), 1)
    assert.equal(await count('group_membership_spans', group, 'left_at is not null'), 1)
    group = await newGroup()
    outcome = await race(group.member, leave(group), group.member, write(group, nextId()))
    assert.equal(outcome.b.error?.code, '42501')
    assert.equal(await count('check_in_credits', group), 0)
  }

  // A configuration save and a check-in serialize on the group, in both orders.
  const reschedule = { check_in: { schedule: 'weekly' } }
  for (const actor of ['member', 'owner']) {
    group = await newGroup()
    outcome = await race(group.owner, save(group, 1, reschedule), group[actor], checkIn(group, nextId()))
    assert.ifError(outcome.b.error)
    group = await newGroup()
    outcome = await race(group[actor], checkIn(group, nextId()), group.owner, save(group, 1, reschedule))
    assert.ifError(outcome.b.error)
    assert.equal(await count('check_in_credits', group), 1)
    assert.equal(await count('group_check_in_versions', group), 2)
  }

  // Two saves from one revision: different values conflict, identical ones do not.
  for (const names of [['Alpha', 'Beta'], ['Beta', 'Alpha']]) {
    group = await newGroup()
    outcome = await race(group.owner, save(group, 1, { name: names[0] }), group.owner, save(group, 1, { name: names[1] }))
    assert.equal(outcome.b.error?.detail, 'config_changed')
    assert.equal((await groupRow(group)).name, names[0])
  }
  group = await newGroup()
  outcome = await race(group.owner, save(group, 1, reschedule), group.owner, save(group, 1, reschedule))
  assert.ifError(outcome.b.error)
  assert.equal((await groupRow(group)).config_revision, 2)
  assert.equal(await count('group_check_in_versions', group), 2)

  // The legacy owner RPCs take the same locks in the same order.
  group = await newGroup()
  outcome = await race(group.owner, save(group, 1, { name: 'New client' }), group.owner, rename(group, 'Old client', 'Race fixture'))
  assert.equal(outcome.b.error?.detail, 'group_name_changed')
  group = await newGroup()
  outcome = await race(group.owner, rename(group, 'Old client', 'Race fixture'), group.owner, save(group, 1, { description: 'Kept' }))
  assert.ifError(outcome.b.error)
  assert.deepEqual(await groupRow(group), { name: 'Old client', description: 'Kept', config_revision: 2 })
  const weekly = group2 => client => call(client,
    "public.set_weekly_check_in_schedule($1, 'enable', null, 'UTC')", [group2.id])
  for (const legacyFirst of [false, true]) {
    group = await newGroup()
    const calls = [save(group, 1, reschedule), weekly(group)]
    if (legacyFirst) calls.reverse()
    outcome = await race(group.owner, calls[0], group.owner, calls[1])
    assert.ifError(outcome.b.error)
  }

  // Two featured discussions on one day leave one pin: the later commit.
  for (const reverse of [false, true]) {
    group = await newGroup()
    const posts = [nextId(), nextId()]
    for (const id of posts) {
      await asMember(first, group.member)
      await post(group, id)(first)
      await first.query('commit')
    }
    if (reverse) posts.reverse()
    outcome = await race(group.owner, pin(posts[0]), group.owner, pin(posts[1]))
    assert.ifError(outcome.b.error)
    assert.equal(outcome.b.value.post_id, posts[1])
    assert.equal(await count('community_pins', group), 1)
  }

  // Concurrent configured creation with one request ID.
  const creator = nextId()
  await admin.query('insert into auth.users (id) values ($1)', [creator])
  for (const secondName of ['Created once', 'Created differently']) {
    const target = { id: nextId() }
    const create = name => client => call(client, 'public.create_group_with_config($1, $2)', [target.id, { name }])
    outcome = await race(creator, create('Created once'), creator, create(secondName))
    if (secondName === 'Created once') assert.ifError(outcome.b.error)
    else assert.equal(outcome.b.error?.detail, 'request_reused')
    assert.equal(await count('group_members', target), 1)
  }

  // Goals (TD-02 section 12.2).
  async function newGoal(group, definition, actor = group.owner) {
    const id = nextId()
    await admin.query("select set_config('request.jwt.claim.sub', $1, false)", [actor])
    await admin.query('select public.save_goal($1, $2, null, $3)', [id, group.id, definition])
    return id
  }
  const record = (goal, id, kind = 'add', amount = 6) => client => call(client,
    'public.record_goal_activity($1, $2, $3, $4, $5)', [goal, id, today, kind, amount])
  const complete = (goal, id) => record(goal, id, 'complete', null)
  const edit = (group, goal, revision, patch) => client => call(client,
    'public.save_goal($1, $2, $3, $4)', [goal, group.id, revision, patch])
  const archive = goal => client => call(client, 'public.archive_goal($1, 1)', [goal])
  const goalRow = async goal => (await admin.query(
    'select achieved_at, archived_at from public.goals where id = $1', [goal])).rows[0]
  const celebrations = async goal => Number((await admin.query(
    'select count(*) from public.community_posts where goal_id = $1', [goal])).rows[0].count)
  const records = async goal => Number((await admin.query(
    'select count(*) from public.goal_activity where goal_id = $1', [goal])).rows[0].count)

  const source = { name: 'Source', method: 'add', unit: 'km', rhythm: 'daily', target: 5 }
  const sprint = (goal, target) => ({
    name: 'Sprint', kind: 'linked_campaign', source_goal_id: goal, collective_target: target,
  })
  const total = { name: 'Total', method: 'add', unit: 'km', participation: 'collective',
    collective_rhythm: 'one_time', collective_target: 100 }

  // Same-day completions, and the same request twice.
  group = await newGroup()
  let goal = await newGoal(group, { name: 'Daily', method: 'complete', rhythm: 'daily' })
  outcome = await race(group.member, complete(goal, nextId()), group.member, complete(goal, nextId()))
  assert.equal(outcome.b.error?.detail, 'already_completed')
  assert.equal(await records(goal), 1)
  group = await newGroup()
  goal = await newGoal(group, source)
  request = nextId()
  outcome = await race(group.member, record(goal, request), group.member, record(goal, request))
  assert.ifError(outcome.b.error)
  assert.equal(outcome.b.value.activity.id, request)
  assert.equal(await records(goal), 1)

  // A check-in against goal progress: one credit, from the first committer.
  for (const recordFirst of [false, true]) {
    group = await newGroup()
    goal = await newGoal(group, source)
    const calls = [checkIn(group, nextId()), record(goal, nextId())]
    if (recordFirst) calls.reverse()
    outcome = await race(group.member, calls[0], group.member, calls[1])
    assert.ifError(outcome.b.error)
    assert.equal(await count('check_in_credits', group,
      `source = '${recordFirst ? 'goal_activity' : 'check_in'}'`), 1)
  }

  // Two contributions that only together cross a sprint target celebrate once.
  for (const reverse of [false, true]) {
    group = await newGroup()
    goal = await newGoal(group, source)
    const campaign = await newGoal(group, sprint(goal, 10))
    const users = [group.owner, group.member]
    if (reverse) users.reverse()
    outcome = await race(users[0], record(goal, nextId()), users[1], record(goal, nextId()))
    assert.ifError(outcome.b.error)
    assert.deepEqual(outcome.a.achieved_goal_ids, [])
    assert.deepEqual(outcome.b.value.achieved_goal_ids, [campaign])
    assert.equal(await celebrations(campaign), 1)
  }

  // A contribution against lowering a one-time target: whichever is second attains it.
  for (const editFirst of [false, true]) {
    group = await newGroup()
    goal = await newGoal(group, total)
    const calls = [
      [group.member, record(goal, nextId())],
      [group.owner, edit(group, goal, 1, { collective_target: 5 })],
    ]
    if (editFirst) calls.reverse()
    outcome = await race(...calls[0], ...calls[1])
    assert.ifError(outcome.b.error)
    assert.ok((await goalRow(goal)).achieved_at)
    assert.equal(await celebrations(goal), 1)
  }

  // Launching a sprint against a source contribution: exact pre-launch exclusion.
  for (const sprintFirst of [false, true]) {
    group = await newGroup()
    goal = await newGoal(group, source)
    const campaign = nextId()
    const calls = [
      [group.member, record(goal, nextId())],
      [group.owner, client => call(client, 'public.save_goal($1, $2, null, $3)',
        [campaign, group.id, sprint(goal, 5)])],
    ]
    if (sprintFirst) calls.reverse()
    outcome = await race(...calls[0], ...calls[1])
    assert.ifError(outcome.b.error)
    assert.equal(Boolean((await goalRow(campaign)).achieved_at), sprintFirst)
    assert.equal(await celebrations(campaign), sprintFirst ? 1 : 0)
  }

  // Archiving a source against its sprint, and against a new sprint.
  group = await newGroup()
  goal = await newGoal(group, source)
  let campaign = await newGoal(group, sprint(goal, 50))
  outcome = await race(group.owner, archive(campaign), group.owner, archive(goal))
  assert.ifError(outcome.b.error)
  for (const archiveFirst of [false, true]) {
    group = await newGroup()
    goal = await newGoal(group, source)
    campaign = nextId()
    const calls = [
      client => call(client, 'public.save_goal($1, $2, null, $3)', [campaign, group.id, sprint(goal, 50)]),
      archive(goal),
    ]
    if (archiveFirst) calls.reverse()
    outcome = await race(group.owner, calls[0], group.owner, calls[1])
    assert.equal(outcome.b.error?.detail, archiveFirst ? 'invalid_source' : 'goal_has_active_sprint')
  }

  // Concurrent goal creation with one request ID.
  for (const name of ['Source', 'Other']) {
    group = await newGroup()
    const id = nextId()
    const create = definition => client => call(client, 'public.save_goal($1, $2, null, $3)',
      [id, group.id, definition])
    outcome = await race(group.owner, create(source), group.owner, create({ ...source, name }))
    if (name === 'Source') assert.ifError(outcome.b.error)
    else assert.equal(outcome.b.error?.detail, 'request_reused')
  }

  // Leaving during a goal record.
  group = await newGroup()
  goal = await newGoal(group, source)
  outcome = await race(group.member, record(goal, nextId()), group.member, leave(group))
  assert.ifError(outcome.b.error)
  assert.equal(await records(goal), 1)
  group = await newGroup()
  goal = await newGoal(group, source)
  outcome = await race(group.member, leave(group), group.member, record(goal, nextId()))
  assert.equal(outcome.b.error?.code, '42501')
  assert.equal(await records(goal), 0)

  const operations = await stress({ connectionString, admin, asMember, today, newGroup, newGoal, nextId, call })
  console.log(`Passed redesign races and ${operations} unscripted concurrent operations without deadlock.`)
}

// Many connections issuing unrelated writes against one group. Expected refusals
// are fine; a deadlock, timeout, or unexpected error is not.
async function stress({ connectionString, admin, asMember, today, newGroup, newGoal, nextId, call }) {
  const group = await newGroup()
  const members = [group.member]
  for (let index = 0; index < 4; index += 1) {
    const user = nextId()
    await admin.query('insert into auth.users (id) values ($1)', [user])
    await admin.query("insert into public.group_members (group_id, user_id, role) values ($1, $2, 'member')",
      [group.id, user])
    members.push(user)
  }
  await admin.query("select set_config('request.jwt.claim.sub', $1, false)", [group.owner])
  const { rows: [{ token }] } = await admin.query('select token from public.create_group_invite($1)', [group.id])

  const posts = [nextId()]
  await admin.query('select public.create_post($1, $2, $3)', [group.id, posts[0], 'Seed'])

  const source = await newGoal(group, {
    name: 'Busy source', method: 'add', unit: 'km', rhythm: 'weekly', target: 20, personalized: true,
  })
  const total = await newGoal(group, {
    name: 'Busy total', method: 'add', unit: 'km', participation: 'collective',
    collective_rhythm: 'one_time', collective_target: 1000,
  })
  const sprints = []

  let performed = 0
  const pick = list => list[Math.floor(Math.random() * list.length)]

  async function worker(user) {
    const client = new pg.Client({ connectionString, connectionTimeoutMillis: 3000 })
    await client.connect()
    const owner = user === group.owner
    const created = []
    const shared = [
      () => call(client, 'public.check_in($1, $2, $3)', [group.id, nextId(), today]),
      () => call(client, 'public.create_post($1, $2, $3)', [group.id, nextId(), 'Busy']),
      () => call(client, 'public.create_post($1, $2, $3, $4)', [group.id, nextId(), 'Reply', pick(posts)]),
      () => call(client, "public.set_reaction($1, 'encourage', $2)", [pick(posts), Math.random() < 0.5]),
      () => call(client, "public.record_goal_activity($1, $2, $3, 'add', $4)",
        [pick([source, total]), nextId(), today, pick([1, 5, 20])]),
      () => call(client, 'public.set_my_goal_target($1, $2)', [source, pick([10, 30])]),
      async () => {
        const { records } = await call(client, 'public.get_goal_history($1)', [pick([source, total])])
        const mine = records.filter(item => item.can_correct)
        return mine.length && call(client, 'public.void_goal_activity($1)', [pick(mine).id])
      },
    ]
    const ownerOnly = [
      async () => {
        const config = await call(client, 'public.get_group_config($1)', [group.id])
        return call(client, 'public.update_group_settings($1, $2, $3)', [group.id, config.config_revision, {
          description: pick(['One', 'Two']), check_in: { group_threshold: pick([50, 75, 100]) },
        }])
      },
      () => call(client, 'public.pin_post($1)', [pick(posts)]),
      () => call(client, 'public.unpin_post($1)', [group.id]),
      () => call(client, 'public.set_check_in_prompt($1, $2)', [group.id, pick(['A?', 'B?'])]),
      async () => {
        const id = nextId()
        await call(client, 'public.save_goal($1, $2, null, $3)', [id, group.id,
          { name: 'Busy sprint', kind: 'linked_campaign', source_goal_id: source, collective_target: pick([5, 50]) }])
        created.push(id)
      },
      () => sprints.length && call(client, 'public.archive_goal($1, 1)', [pick(sprints)]),
      async () => {
        const page = await call(client, 'public.get_group_page($1)', [group.id])
        const goal = page.goals.find(item => item.id === total)
        return call(client, 'public.save_goal($1, $2, $3, $4)',
          [total, group.id, goal.revision, { collective_target: pick([50, 500, 2000]) }])
      },
    ]
    const memberOnly = [
      async () => {
        const { rows } = await client.query(
          'select joined_at::text as joined from public.group_members where group_id = $1 and user_id = auth.uid()',
          [group.id])
        return rows.length
          ? call(client, 'public.leave_group($1, $2)', [group.id, rows[0].joined])
          : call(client, 'public.join_group_by_invite($1)', [token])
      },
    ]
    try {
      for (let step = 0; step < 60; step += 1) {
        created.length = 0
        const operation = pick(owner ? [...shared, ...ownerOnly] : [...shared, ...shared, ...memberOnly])
        await asMember(client, user)
        try {
          await operation()
          await client.query('commit')
          sprints.push(...created)
        } catch (error) {
          await client.query('rollback')
          const expected = error.code === '42501' || error.code === 'PT409'
          if (!expected) throw new Error(`Concurrent operation failed [${error.code}]: ${error.message}`)
        }
        performed += 1
      }
    } finally {
      await client.end()
    }
  }

  // Two sessions for the owner and for the first member, so one user also races itself.
  const sessions = [group.owner, group.owner, group.member, ...members]
  const results = await Promise.allSettled(sessions.map(worker))
  const failure = results.find(result => result.status === 'rejected')
  if (failure) throw failure.reason

  const { rows: [integrity] } = await admin.query(`
    select
      (select count(*) from public.group_members m where m.group_id = $1) as memberships,
      (select count(*) from public.group_membership_spans s where s.group_id = $1 and s.left_at is null) as open_spans,
      (select count(*) from public.group_check_in_versions v where v.group_id = $1 and v.effective_from > now()) as pending
  `, [group.id])
  assert.equal(integrity.open_spans, integrity.memberships, 'every membership has exactly one open span')
  assert.ok(Number(integrity.pending) <= 1, 'at most one pending check-in version')
  const { rows: broken } = await admin.query(`
    select g.id from public.goals g
    left join public.community_posts p on p.goal_id = g.id
    where g.group_id = $1
    group by g.id
    having count(p.id) <> (g.achieved_at is not null)::int
  `, [group.id])
  assert.deepEqual(broken, [], 'every attained goal has exactly one celebration')
  return performed
}
