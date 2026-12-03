// The pure logic behind the group page: order, packing, period boundaries,
// drafts, feed merging, and history.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { GroupPage, PostView } from '../../src/lib/api/types.ts'
import { applyCheckIn } from '../../src/lib/page/checkIn.ts'
import { maximumDelay, minimumDelay, nextBoundary, nextMidnight, refreshDelay, retryDelay } from '../../src/lib/page/clock.ts'
import { compose } from '../../src/lib/page/compose.ts'
import { attemptFor, draftKey, emptyDraft, readDraft, settle, writeDraft } from '../../src/lib/page/drafts.ts'
import {
  addPost, appendPage, findPost, groupByDay, mergeFirstPage, postCredit, setReaction, toggled,
} from '../../src/lib/page/feed.ts'
import { addDays, formatTime, localDateOf, pendingChangeText, upcomingDay, weekdayIndex } from '../../src/lib/page/format.ts'
import { calendar, isWeekly, joinHistory, tally } from '../../src/lib/page/history.ts'
import { periodNameOf } from '../../src/lib/page/overview.ts'
import { packTiles } from '../../src/lib/page/packTiles.ts'
import { contracts, scenario, scenarios } from '../support/fixtures.ts'

const page = (number: number, name: string): GroupPage => scenario(number).pages[name]
const instant = (text: string) => Date.parse(text)

test('regions keep one order and none is empty', () => {
  for (const { pages } of scenarios) {
    for (const value of Object.values(pages)) {
      const layout = compose(value)
      const order = ['identity', 'accountability', 'featured', 'shared', 'personal', 'community']
      assert.deepEqual(layout.regions, order.filter((region) => layout.regions.includes(region as never)))
      assert.equal(layout.regions.at(-1), 'community')
      assert.equal(layout.regions.includes('shared'), layout.shared.length > 0)
      assert.equal(layout.regions.includes('featured'), layout.featured !== null)
      assert.equal(layout.regions.includes('personal'), layout.personal !== null)
    }
  }
})

test('selected widgets follow canonical order, participation apart', () => {
  const maximum = compose(page(18, 'maximum'))
  assert.equal(maximum.participation, true)
  assert.deepEqual(maximum.tiles,
    ['checkin_streak_personal', 'checkin_streak_group', 'checkin_total_personal', 'checkin_total_group'])
  const minimum = compose(page(18, 'minimum'))
  assert.equal(minimum.participation, false)
  assert.deepEqual(minimum.tiles, [])
})

test('featured and personal goals are placed once', () => {
  const featured = compose(page(27, 'featured'))
  assert.equal(featured.featured?.name, 'Second')
  assert.deepEqual(featured.shared.map((goal) => goal.name), ['First'])
  const other = compose(page(6, 'other'))
  assert.equal(other.personal?.yours.length, 0)
  assert.equal(other.personal?.others.length, 1)
  assert.equal(other.personal?.others[0].goals.length, 3)
  assert.equal(compose(page(6, 'creator')).personal?.yours.length, 3)
})

test('tiles fill every row in order', () => {
  const sizes = ['compact', 'half', 'full'] as const
  for (let seed = 0; seed < 243; seed += 1) {
    const tiles = Array.from({ length: 1 + (seed % 5) }, (_, key) => ({ key, size: sizes[Math.floor(seed / 3 ** key) % 3] }))
    for (const columns of [1, 2, 4] as const) {
      const placed = packTiles(tiles, columns)
      assert.deepEqual(placed.map((tile) => tile.key), tiles.map((tile) => tile.key))
      let used = 0
      for (const tile of placed) {
        used += tile.span
        assert.ok(used <= columns, `${seed}/${columns}`)
        used %= columns
      }
      assert.equal(used, 0, `${seed}/${columns}`)
    }
  }
  assert.deepEqual(packTiles([{ key: 'a', size: 'compact' }, { key: 'b', size: 'full' }], 4),
    [{ key: 'a', span: 4 }, { key: 'b', span: 4 }])
})

test('dates follow the group zone across a daylight-saving change (scenario 16)', () => {
  const changeDay = page(16, 'changeDay')
  assert.equal(localDateOf(changeDay.server_now, changeDay.time_zone), changeDay.today)
  assert.equal(formatTime(changeDay.check_in.period!.opens_at, changeDay.time_zone), '12:00 AM')
  assert.equal(formatTime(changeDay.check_in.period!.closes_at, changeDay.time_zone), '12:00 AM')
  // The 23-hour day ends at the real midnight.
  assert.equal(nextMidnight(instant('2027-03-14T12:00:00Z'), 'America/Chicago'), instant('2027-03-15T05:00:00Z'))
  assert.equal(nextMidnight(instant('2026-11-01T12:00:00Z'), 'America/Chicago'), instant('2026-11-02T06:00:00Z'))
  assert.equal(nextMidnight(instant('2027-01-13T18:00:00Z'), 'Asia/Kolkata'), instant('2027-01-13T18:30:00Z'))
})

test('an unscheduled day reloads when the next period opens (scenario 8)', () => {
  const offDay = page(8, 'offDay')
  assert.equal(offDay.check_in.period, null)
  assert.equal(nextBoundary(offDay), instant(offDay.check_in.next_opens_at!))
  assert.equal(upcomingDay(offDay.check_in.next_opens_at!, offDay.today, offDay.time_zone), 'tomorrow')
  const elapsed = 60_000
  assert.equal(refreshDelay(offDay, elapsed), Math.min(maximumDelay,
    instant(offDay.check_in.next_opens_at!) - instant(offDay.server_now) - elapsed + 500))
  assert.notEqual(page(8, 'nextDay').check_in.period, null)
})

test('a pin and a period end bound the reload (scenario 22)', () => {
  const before = page(22, 'beforeMidnight')
  assert.equal(nextBoundary(before), instant(before.pin!.expires_at))
  assert.equal(refreshDelay(before, 0), 60_500)
  // Overdue, but never a tight loop.
  assert.equal(refreshDelay(before, 3_600_000), minimumDelay)
  assert.ok(retryDelay(1) >= 5_000 && retryDelay(20) === 300_000)
})

test('the delay ignores the device clock', () => {
  const value = page(1, 'owner')
  const real = Date.now
  try {
    const delay = refreshDelay(value, 1_000)
    Date.now = () => 0
    assert.equal(refreshDelay(value, 1_000), delay)
  } finally {
    Date.now = real
  }
})

test('calendar dates move without a time zone', () => {
  assert.equal(addDays('2027-02-28', 1), '2027-03-01')
  assert.equal(weekdayIndex('2027-01-11'), 0)
  assert.equal(weekdayIndex('2027-01-17'), 6)
  assert.equal(pendingChangeText({
    version: 2, effective_from: '2027-01-18T06:00:00Z', activated_at: '2027-01-13T06:00:00Z', schedule: 'weekly',
    weekday_mask: null, mode: 'guided', group_threshold: 100,
  }, '2027-01-13', 'America/Chicago'), 'From Monday, Jan 18: weekly check-ins, with a question.')
})

test('one request id lasts as long as what is sent', () => {
  let made = 0
  const newId = () => `id-${made += 1}`
  const draft = { text: 'hello', attempt: null }
  const first = attemptFor(draft, { body: 'hello' }, newId)
  assert.equal(attemptFor({ ...draft, attempt: first }, { body: 'hello' }, newId).id, first.id)
  assert.notEqual(attemptFor({ ...draft, attempt: first }, { body: 'hello!' }, newId).id, first.id)
})

test('drafts survive a reload and a broken store', () => {
  const kept = new Map<string, string>()
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => { kept.set(key, value) },
    removeItem: (key: string) => { kept.delete(key) },
  }
  const key = draftKey('user', 'group', 'post')
  assert.notEqual(key, draftKey('other', 'group', 'post'))
  const draft = { text: 'half written', attempt: { id: 'a', payload: '{}' } }
  writeDraft(storage, key, draft)
  assert.deepEqual(readDraft(storage, key), draft)
  writeDraft(storage, key, emptyDraft)
  assert.equal(kept.size, 0)
  kept.set(key, 'not json')
  assert.deepEqual(readDraft(storage, key), emptyDraft)
  const refusing = { ...storage, setItem: () => { throw new Error('full') }, getItem: () => { throw new Error('blocked') } }
  writeDraft(refusing, key, draft)
  assert.deepEqual(readDraft(refusing, key), emptyDraft)
})

test('an unconfirmed attempt settles against the server copy', () => {
  const attempt = { id: 'a', payload: '{}' }
  assert.equal(settle({ text: 'hi ', attempt }, undefined).outcome, 'unknown')
  assert.deepEqual(settle({ text: 'hi ', attempt }, 'hi'), { draft: emptyDraft, outcome: 'sent' })
  assert.deepEqual(settle({ text: 'hi, edited', attempt }, 'hi'),
    { draft: { text: 'hi, edited', attempt: null }, outcome: 'sent_then_edited' })
})

test('reloading the feed never repeats a post', () => {
  const feed = scenario(1).feeds!.reactor
  const merged = mergeFirstPage(mergeFirstPage(null, feed), feed)
  assert.deepEqual(merged.items.map((item) => item.id), feed.items.map((item) => item.id))
  const post: PostView = { ...contracts.create_post[0], id: 'new', parent_id: null, created_at: '2027-01-13T19:00:00+00:00' }
  const withPost = addPost(addPost(merged.items, post), post)
  assert.equal(withPost.filter((item) => item.id === 'new').length, 1)
  assert.equal(withPost[0].id, 'new')
  const reply: PostView = { ...post, id: 'reply', type: 'reply', parent_id: 'new' }
  const replied = addPost(addPost(withPost, reply), reply)
  assert.equal(findPost(replied, 'reply')?.parent_id, 'new')
  assert.equal(replied[0].type !== 'legacy_check_in' && replied[0].replies.length, 1)
  const encouraged = setReaction(replied, 'reply', toggled(reply.reactions.encourage, true))
  assert.deepEqual(findPost(encouraged, 'reply')?.reactions.encourage, { count: reply.reactions.encourage.count + 1, mine: true })
})

test('older pages survive a reload unless a gap would hide posts', () => {
  const items = scenario(1).feeds!.reactor.items
  const [newest, oldest] = [items[0], items[items.length - 1]]
  const first = mergeFirstPage(null, { items: [newest], next_cursor: { created_at: newest.created_at, id: newest.id } })
  const both = appendPage(first, { items: [oldest], next_cursor: null })
  const reloaded = mergeFirstPage(both, { items: [newest], next_cursor: { created_at: newest.created_at, id: newest.id } })
  assert.deepEqual(reloaded.items.map((item) => item.id), [newest.id, oldest.id])
  assert.equal(reloaded.cursor, null)
  const far = { ...newest, id: 'far', created_at: '2027-02-01T00:00:00+00:00' }
  const jumped = mergeFirstPage(both, { items: [far], next_cursor: { created_at: far.created_at, id: far.id } })
  assert.deepEqual(jumped.items.map((item) => item.id), ['far'])
})

test('the feed separates days in the group zone', () => {
  const value = page(1, 'reactor')
  const days = groupByDay(scenario(1).feeds!.reactor.items, value.time_zone)
  assert.equal(new Set(days.map((day) => day.date)).size, days.length)
})

test('posting reports credit only when this period just gained it', () => {
  const quick = page(1, 'reactor').check_in
  const credited = { ...quick, me: { ...quick.me, credited: true } }
  assert.equal(postCredit(quick, credited), 'counted')
  assert.equal(postCredit(credited, credited), 'none')
  assert.equal(postCredit(undefined, quick), 'none')
  const guided = page(2, 'loggedOnly').check_in
  assert.equal(postCredit(guided, guided), 'needs_answer')
})

test('a confirmed check-in shows at once', () => {
  const before = page(1, 'reactor')
  const date = before.check_in.period!.date
  const after = applyCheckIn(before, {
    period_date: date, credited: true, source: 'check_in', credited_at: before.server_now, answer: null,
  })
  const field = after.check_in.widgets.participation_current!
  assert.equal(after.check_in.me.credited, true)
  assert.equal(field.credited, before.check_in.widgets.participation_current!.credited + 1)
  assert.ok(field.members.find((member) => member.is_you)!.credited)
  // A retry that landed in an earlier period changes nothing shown now.
  assert.equal(applyCheckIn(before, {
    period_date: addDays(date, -1), credited: true, source: 'check_in', credited_at: before.server_now, answer: null,
  }), before)
})

test('history covers its dates once, weeks starting Monday', () => {
  const history = scenario(8).checkInHistories!.member
  const zone = page(8, 'nextDay').time_zone
  const weeks = calendar(history, zone)
  for (const week of weeks) assert.equal(weekdayIndex(week.start), 0)
  const days = weeks.flatMap((week) => week.days).filter((day) => day !== null)
  assert.equal(days[0].date, history.first_date)
  assert.equal(days.at(-1)!.date, history.to)
  assert.equal(days.filter((day) => day.period).length, history.periods.length)
  assert.ok(days.some((day) => day.state === 'none'))
  assert.deepEqual(joinHistory(history, history).periods, history.periods)
  const { checked, counted } = tally(history.periods)
  assert.ok(checked <= counted)
})

test('a weekly period covers its whole week', () => {
  const week = {
    period_date: '2027-01-11', opens_at: '2027-01-11T06:00:00Z', closes_at: '2027-01-18T06:00:00Z', partial: false,
    credited: true, outcome: 'success' as const,
    group: { outcome: 'success' as const, provisional: false, eligible: 2, required: 2, actual: 2 },
  }
  assert.equal(isWeekly(week, 'America/Chicago'), true)
  const days = calendar({ from: '2027-01-11', to: '2027-01-17', first_date: '2027-01-11', periods: [week] }, 'America/Chicago')[0].days
  assert.equal(days.filter((day) => day?.state === 'checked').length, 7)
  assert.equal(periodNameOf({ date: week.period_date, opens_at: week.opens_at, closes_at: week.closes_at }, 'America/Chicago'), 'this week')
  assert.equal(periodNameOf({ date: '2027-03-14', opens_at: '2027-03-14T06:00:00Z', closes_at: '2027-03-15T05:00:00Z' }, 'America/Chicago'), 'today')
})
