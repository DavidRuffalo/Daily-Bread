import assert from 'node:assert/strict'

export const base = '/Daily-Bread/'
export const userId = '11000000-0000-4000-a000-000000000001'
export const ownerId = '11000000-0000-4000-a000-000000000002'
export const groupId = '22000000-0000-4000-a000-000000000001'
export const groupName = 'Morning readers'
export const question = 'What encouraged you this week?'
export const invite = '1'.repeat(64)
export const account = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'member@example.invalid',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [] }
export const group = { id: groupId, name: groupName, created_by: ownerId, created_at: '2026-11-05T00:00:00Z' }

export function authSession(user = account) {
  const now = Math.floor(Date.now() / 1000)
  const encode = (part) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const accessToken = [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ sub: user.id, role: user.role, iat: now, exp: now + 3600 }),
    encode('fixture'),
  ].join('.')
  return { access_token: accessToken, refresh_token: 'fixture-refresh', expires_in: 3600,
    expires_at: now + 3600, token_type: 'bearer', user }
}

export function createFixture({
  joined = true, owner = false, weekly = false, history = [], legacyHistory = false, additionalGroups = [],
  failProgressOnce = false, failSupportOnce = false, memberRemoval = false,
  failExportOnce = false, expireExportMembership = false,
  todayRoutine = false, scriptureChallenge = false, sample = null,
} = {}) {
  const requests = { joins: 0, posts: 0, weeklyPosts: 0, removals: 0 }
  const user = sample?.user ?? account
  const viewerId = user.id
  const viewerName = sample?.viewerName ?? 'Member fixture'
  const ownerName = sample?.ownerName ?? 'Group owner'
  const memberName = sample?.memberName ?? 'Casey'
  const fixtureGroup = { ...group, ...sample?.group, created_by: owner ? viewerId : ownerId }
  const fixtureGroupId = fixtureGroup.id
  const joinedAt = sample?.joinedAt ?? '2026-11-05T14:20:00.123456+00:00'
  const memberId = sample?.memberId ?? '11000000-0000-4000-a000-000000000003'
  let memberJoinedAt = joinedAt
  let hasMember = true
  const period = sample?.period ??
    { opens_at: '2026-11-30T00:00:00Z', closes_at: '2026-12-07T00:00:00Z', time_zone: 'UTC' }
  let view = {
    can_manage: owner, state: weekly ? 'open' : 'unscheduled', time_zone: weekly ? 'UTC' : null,
    revision: weekly ? 1 : null, next_opens_at: null, pauses_at: null,
    period: weekly ? period : null, prompt: question, my_check_in_id: null,
  }
  const posts = sample?.posts ?? [...history]
  let olderRequests = 0
  let progressRequests = 0
  let supportRequests = 0
  let exportOlderRequests = 0
  let exportMembershipChecks = 0
  let routineDay = sample?.day ?? '2026-12-02'
  const routineDays = new Map(sample?.routineDays ?? [['2026-12-01', ['read']]])
  let routineWriteFailed = Boolean(sample)
  let challengeJoinedOn = sample?.day ?? null
  let challengeWriteFailed = Boolean(sample)
  function challengeSnapshot() {
    const completedDays = challengeJoinedOn ? [...routineDays.entries()].filter(([day, habits]) =>
      day >= challengeJoinedOn && day <= routineDay && habits.includes('read')).length : 0
    return { joined_on: challengeJoinedOn, completed_days: completedDays }
  }
  function routineSnapshot() {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(routineDay)
      date.setUTCDate(date.getUTCDate() - 6 + index)
      const day = date.toISOString().slice(0, 10)
      return { day, habits: routineDays.get(day) ?? [] }
    })
    const timeZone = sample ? 'UTC' : 'America/Chicago'
    const next = new Date(routineDay + (sample ? 'T00:00:00Z' : 'T06:00:00Z'))
    next.setUTCDate(next.getUTCDate() + 1)
    const checkedInToday = sample
      ? posts.some((post) => post.user_id === viewerId && post.created_at.slice(0, 10) === routineDay)
      : routineDay === '2026-12-02'
    return { day: routineDay, time_zone: timeZone, days, checked_in_today: checkedInToday,
      server_now: sample?.now ?? routineDay + 'T18:00:00Z', next_day_at: next.toISOString() }
  }
  function respond({ url, headers, readJson }) {
    let data
    const endpoint = url.pathname.split('/').at(-1)
    switch (endpoint) {
      case 'token':
        data = authSession(user)
        break
      case 'user':
        data = user
        break
      case 'logout':
        return { status: 204 }
      case 'profiles':
        assert.equal(url.searchParams.get('id'), 'eq.' + viewerId)
        data = { display_name: sample?.viewerName ?? 'Fixture member' }
        break
      case 'get_today_routine':
        if (!todayRoutine) return { status: 404, json: { code: 'PGRST202' } }
        if (!sample) assert.equal(readJson().time_zone_hint, 'America/Chicago')
        data = routineSnapshot()
        break
      case 'set_today_habit': {
        assert.ok(todayRoutine)
        const change = readJson()
        assert.equal(change.expected_day, routineDay)
        if (!routineWriteFailed) {
          routineWriteFailed = true
          return { status: 500, json: { code: 'XX000', message: 'Fixture write failed' } }
        }
        if (!sample && change.habit_key === 'reflect' && routineDay === '2026-12-02') {
          routineDay = '2026-12-03'
          return { status: 409, json: { code: 'PT409', details: 'routine_day_changed' } }
        }
        const habits = new Set(routineDays.get(routineDay) ?? [])
        if (change.is_completed) habits.add(change.habit_key)
        else habits.delete(change.habit_key)
        routineDays.set(routineDay, [...habits])
        data = routineSnapshot()
        break
      }
      case 'get_scripture_challenge':
        if (!scriptureChallenge) return { status: 404, json: { code: 'PGRST202' } }
        data = challengeSnapshot()
        break
      case 'set_scripture_challenge': {
        assert.ok(scriptureChallenge)
        const change = readJson()
        assert.equal(change.expected_day, routineDay)
        if (!challengeWriteFailed) {
          challengeWriteFailed = true
          return { status: 500, json: { code: 'XX000', message: 'Fixture enrollment failed' } }
        }
        challengeJoinedOn = change.joined ? (challengeJoinedOn ?? routineDay) : null
        data = challengeSnapshot()
        break
      }
      case 'groups': {
        const groups = joined ? [fixtureGroup, ...additionalGroups] : additionalGroups
        const selectedId = url.searchParams.get('id')
        data = url.searchParams.get('select') === 'check_in_prompt'
          ? { check_in_prompt: question }
          : selectedId ? groups.filter((item) => 'eq.' + item.id === selectedId) : groups
        break
      }
      case 'group_check_in_history':
      case 'check_ins': {
        if (url.searchParams.get('select') === 'weekly_opens_at,weekly_time_zone') {
          assert.equal(url.searchParams.get('group_id'), 'eq.' + fixtureGroupId)
          assert.equal(url.searchParams.get('user_id'), 'eq.' + viewerId)
          assert.equal(url.searchParams.get('weekly_opens_at'), 'not.is.null')
          assert.equal(url.searchParams.get('order'), 'weekly_opens_at.desc')
          assert.equal(url.searchParams.get('limit'), '4')
          assert.match(headers.prefer, /count=exact/)
          progressRequests += 1
          if (failProgressOnce && progressRequests === 1) {
            return { status: 500, json: { code: 'XX000', message: 'Fixture query failed' } }
          }
          const completed = posts.filter((post) => post.group_id === fixtureGroupId && post.user_id === viewerId && post.weekly_period)
            .map((post) => ({ weekly_opens_at: post.weekly_period.opens_at, weekly_time_zone: post.weekly_period.time_zone }))
            .sort((first, second) => Date.parse(second.weekly_opens_at) - Date.parse(first.weekly_opens_at))
          const recent = completed.slice(0, 4)
          return { json: recent, headers: {
                  'content-range': recent.length ? '0-' + (recent.length - 1) + '/' + completed.length : '*/0',
          } }
        }
        if (endpoint === 'group_check_in_history' && legacyHistory) {
          return { status: 404, json: { code: 'PGRST205' } }
        }
        const limit = url.searchParams.get('limit')
        if (!limit) {
          data = posts.filter((post) => post.group_id === fixtureGroupId)
          break
        }
        assert.equal(url.searchParams.get('group_id'), 'eq.' + fixtureGroupId)
        assert.equal(url.searchParams.get('order'), 'created_at.desc,id.desc')
        const authorFilter = url.searchParams.get('user_id')
        const statusFilter = url.searchParams.get('status')
        const exporting = limit === '101'
        if (exporting) {
          assert.equal(authorFilter, 'eq.' + viewerId)
          assert.equal(statusFilter, null)
        } else {
          assert.equal(limit, '21')
        }
        if (authorFilter !== null) assert.equal(authorFilter, 'eq.' + viewerId)
        if (statusFilter !== null) {
          assert.equal(statusFilter, 'eq.needs_support')
          supportRequests += 1
          if (failSupportOnce && supportRequests === 1) {
            return { status: 500, json: { code: 'XX000', message: 'Fixture query failed' } }
          }
        }
        const matchingPosts = posts.filter((post) =>
          post.group_id === fixtureGroupId &&
          (!authorFilter || post.user_id === viewerId) && (!statusFilter || post.status === 'needs_support'))
        const filter = url.searchParams.get('or')
        if (filter) {
          const cursor = filter.match(/^\(created_at\.lt\."([^"]+)",and\(created_at\.eq\."\1",id\.lt\."([^"]+)"\)\)$/)
          assert.ok(cursor, 'Expected a timestamp and ID cursor')
          assert.ok(matchingPosts.some((post) => post.id === cursor[2] && post.created_at === cursor[1]))
          if (exporting) exportOlderRequests += 1
          else olderRequests += 1
          if (exporting ? failExportOnce && exportOlderRequests === 1 : !sample && olderRequests === 1) {
            return { status: 500, json: { code: 'XX000', message: 'Fixture query failed' } }
          }
          data = matchingPosts.filter((post) => post.created_at < cursor[1]
            || (post.created_at === cursor[1] && post.id < cursor[2])).slice(0, Number(limit))
        } else {
          data = matchingPosts.slice(0, Number(limit))
        }
        break
      }
      case 'rename_group': {
        const rename = readJson()
        assert.ok(owner)
        assert.equal(rename.expected_name, fixtureGroup.name)
        fixtureGroup.name = rename.new_name
        data = fixtureGroup.name
        break
      }
      case 'group_members':
        if (url.searchParams.get('select') === 'group_id') {
          assert.equal(url.searchParams.get('group_id'), 'eq.' + fixtureGroupId)
          assert.equal(url.searchParams.get('user_id'), 'eq.' + viewerId)
          exportMembershipChecks += 1
          data = joined && (!expireExportMembership || exportMembershipChecks === 1) ? [{ group_id: fixtureGroupId }] : []
        } else {
          data = joined ? [{ joined_at: joinedAt }] : []
        }
        break
      case 'leave_group': {
        assert.equal(readJson().expected_joined_at, joinedAt)
        data = joined
        joined = false
        break
      }
      case 'list_group_members_for_owner':
        assert.ok(owner)
        assert.equal(readJson().target_group_id, fixtureGroupId)
        if (!memberRemoval) return { status: 404, json: { code: 'PGRST202' } }
        data = [{ display_name: ownerName, role: 'owner', is_you: true, member_id: null, joined_at: null }]
        if (hasMember) data.push({ display_name: memberName, role: 'member', is_you: false, member_id: memberId, joined_at: memberJoinedAt })
        break
      case 'remove_group_member':
        assert.ok(owner && memberRemoval)
        assert.deepEqual(readJson(), {
          target_group_id: fixtureGroupId, target_member_id: memberId, expected_joined_at: memberJoinedAt,
        })
        requests.removals += 1
        if (!sample && requests.removals === 1) {
          memberJoinedAt = '2026-11-05T14:20:00.123457+00:00'
          return { status: 409, json: { code: 'PT409', details: 'group_membership_changed' } }
        }
        data = hasMember
        hasMember = false
        break
      case 'list_group_members':
        data = [
          { display_name: ownerName, role: 'owner', is_you: owner },
          { display_name: sample?.memberName ?? null, role: 'member', is_you: !owner },
        ]
        break
      case 'get_weekly_check_in':
        data = view
        break
      case 'set_weekly_check_in_schedule': {
        const action = readJson().action
        assert.ok(owner)
        assert.ok(['enable', 'pause'].includes(action))
        view = action === 'enable'
          ? { ...view, state: 'scheduled', time_zone: 'UTC', revision: 1, next_opens_at: period.opens_at }
          : { ...view, state: 'paused', next_opens_at: null, revision: 2 }
        data = view
        break
      }
      case 'submit_weekly_check_in': {
        requests.weeklyPosts += 1
        const posted = readJson()
        assert.equal(posted.expected_opens_at, period.opens_at)
        if (!sample && requests.weeklyPosts === 1) {
          view = { ...view, prompt: 'What helped you this week?' }
          return {
            status: 409,
            json: { code: 'PT409', details: 'weekly_prompt_changed', message: 'Question changed' },
          }
        }
        assert.equal(posted.expected_prompt, view.prompt)
        data = { id: posted.check_in_id, group_id: fixtureGroupId, user_id: viewerId, author_name: viewerName,
          status: posted.check_in_status, note: posted.check_in_note, prompt: view.prompt,
          created_at: new Date().toISOString(), weekly_period: period }
        posts.unshift(data)
        view = { ...view, state: 'submitted', my_check_in_id: posted.check_in_id }
        break
      }
      case 'preview_group_invite':
        data = { group_id: fixtureGroupId, group_name: fixtureGroup.name, expires_at: '2099-12-31T00:00:00Z', already_member: joined }
        break
      case 'join_group_by_invite':
        requests.joins += 1
        joined = true
        data = { id: fixtureGroupId }
        break
      case 'submit_check_in': {
        requests.posts += 1
        const posted = readJson()
        assert.equal(posted.target_group_id, fixtureGroupId)
        assert.equal(posted.expected_prompt, question)
        data = { id: posted.check_in_id, group_id: fixtureGroupId, user_id: viewerId, author_name: viewerName,
          status: posted.check_in_status, note: posted.check_in_note, prompt: question, created_at: new Date().toISOString() }
        posts.unshift(data)
        break
      }
      default:
        return undefined
    }

    assert.ok(data !== undefined)
    return { json: data, headers: {
      'content-range': posts.length ? '0-' + (posts.length - 1) + '/' + posts.length : '*/0',
    } }
  }
  return { requests, respond }
}
