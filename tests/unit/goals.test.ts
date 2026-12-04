// Goal wording, input rules, and chart arithmetic, over the generated fixtures.
import assert from 'node:assert/strict'
import test from 'node:test'
import { groupStreakStatus } from '../../src/components/widgets/goalWording.ts'
import { goalWidgetInfo } from '../../src/components/widgets/registry.ts'
import type { GoalItem, GroupPage } from '../../src/lib/api/types.ts'
import { goalWidgetKeys } from '../../src/lib/config/compatibility.ts'
import { blockSize, calendarCells, paddedDomain, percent, runningTotals, timePositions } from '../../src/lib/page/chart.ts'
import {
  applyGoal, closedReason, collectiveStatus, findGoal, goalAccent, goalSummary, ownStatus, parseAmount, parseTarget,
  periodRange, quantity,
} from '../../src/lib/page/goals.ts'
import { scenario, scenarios } from '../support/fixtures.ts'

const page = (number: number, name: string): GroupPage => scenario(number).pages[name]
const goals = (value: GroupPage) => [...value.goals, ...value.personal_goals]
const named = (value: GroupPage, name: string): GoalItem => goals(value).find((goal) => goal.name === name)!

test('every fixture goal can be described', () => {
  for (const { pages } of scenarios) {
    for (const value of Object.values(pages)) {
      for (const goal of goals(value)) {
        assert.ok(goalSummary(goal))
        assert.ok(goalAccent(goal))
        assert.doesNotMatch(`${ownStatus(goal)} ${collectiveStatus(goal)} ${goalSummary(goal)}`, /NaN|undefined/)
        const reason = closedReason(goal, value.today, value.time_zone)
        if (goal.can_participate) assert.equal(reason, null, goal.name)
        else if (goal.kind !== 'linked_campaign') assert.ok(reason, goal.name)
      }
    }
  }
  assert.deepEqual(Object.keys(goalWidgetInfo).sort(), [...goalWidgetKeys].sort())
})

test('only the creator is offered a record on a personal goal', () => {
  const other = page(6, 'other')
  for (const goal of other.personal_goals) {
    assert.match(closedReason(goal, other.today, other.time_zone) ?? '', /^Only .+ records on this goal\.$/)
  }
})

test('a 30-day cycle is named by its own dates', () => {
  const first = page(13, 'firstCycle')
  assert.equal(periodRange(first.goals[0].me!.period!, first.time_zone), 'Jan 15 to Feb 13')
})

test('a measurement shows the latest value', () => {
  assert.match(ownStatus(named(page(7, 'member'), 'Emergency fund'))!, /600 dollars/)
})

test('no eligible members is neutral, with no division', () => {
  const goal = page(23, 'owner').goals[0]
  assert.equal(goal.widgets.combined_attainment?.ratio ?? null, null)
  const streak = goal.widgets.goal_streak_group!
  assert.match(groupStreakStatus(goal, streak.today, streak.basis, streak.threshold), /Nobody is expected/)
})

test('thresholds separate a pending streak from one met so far', () => {
  const value = page(3, 'owner')
  const status = (name: string) => {
    const goal = named(value, name)
    const streak = goal.widgets.goal_streak_group!
    return groupStreakStatus(goal, streak.today, streak.basis, streak.threshold)
  }
  assert.match(status('Read together'), /^Pending: needs 4 of 4/)
  assert.match(status('Read, most of us'), /^Met so far: 3 of 4/)
})

test('amounts follow the database rules', () => {
  assert.deepEqual(parseAmount(' 1,250.5 ', 'add'), { value: 1250.5 })
  assert.deepEqual(parseAmount('0', 'update'), { value: 0 })
  assert.deepEqual(parseAmount('-3', 'update'), { value: -3 })
  assert.deepEqual(parseAmount('2.50000', 'add'), { value: 2.5 })
  for (const text of ['', 'two', '0', '-1', '1.23456', '1000000000000', '1e3']) {
    assert.ok('error' in parseAmount(text, 'add'), text)
  }
  assert.deepEqual(parseTarget('3', { method: 'complete', rhythm: 'weekly' }), { value: 3 })
  assert.ok('error' in parseTarget('8', { method: 'complete', rhythm: 'weekly' }))
  assert.ok('error' in parseTarget('2.5', { method: 'complete', rhythm: 'every_30_days' }))
})

test('a returned goal replaces its copy without moving', () => {
  const value = page(27, 'featured')
  const featured = value.goals.find((goal) => goal.featured)!
  const next = applyGoal(value, { ...featured, name: 'Renamed', featured: false })
  assert.deepEqual(next.goals.map((goal) => goal.id), value.goals.map((goal) => goal.id))
  assert.equal(findGoal(next, featured.id)?.name, 'Renamed')
  assert.equal(findGoal(next, featured.id)?.featured, true)
})

test('calendar cells run in Monday-start weeks', () => {
  const cells = calendarCells('2027-01-06', '2027-01-12', ['2027-01-08'])
  assert.deepEqual(cells.map((cell) => [cell.week, cell.day]), [[0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [1, 0], [1, 1]])
  assert.deepEqual(cells.filter((cell) => cell.done).map((cell) => cell.date), ['2027-01-08'])
  assert.equal(cells.at(-1)?.today, true)
})

test('chart arithmetic stays honest at the edges', () => {
  assert.deepEqual(runningTotals([{ amount: 0.1 }, { amount: 0.2 }]).map((day) => day.total), [0.1, 0.3])
  assert.equal(percent(0.999), 99)
  assert.equal(percent(1), 100)
  assert.deepEqual(timePositions(['2027-01-01T00:00:00Z']), [0.5])
  assert.deepEqual(timePositions(['2027-01-01T00:00:00Z', '2027-01-02T00:00:00Z', '2027-01-05T00:00:00Z']), [0, 0.25, 1])
  const flat = paddedDomain([5, 5])
  assert.ok(flat.min < 5 && flat.max > 5)
  assert.equal(paddedDomain([0, 10]).min, 0)
  for (const total of [0, 13, 50, 51, 600, 123456]) assert.ok(total / blockSize(total) <= 50)
})

test('one of something is singular only when that is safe', () => {
  const one = (unit: string) => quantity(1, unit)
  assert.deepEqual(['workouts', 'push-ups', 'miles', 'dollars'].map(one), ['1 workout', '1 push-up', '1 mile', '1 dollar'])
  assert.deepEqual(['glasses', 'calories', 'bpm', 'bags of litter'].map(one),
    ['1 glasses', '1 calories', '1 bpm', '1 bags of litter'])
  assert.equal(quantity(2, 'miles'), '2 miles')
})
