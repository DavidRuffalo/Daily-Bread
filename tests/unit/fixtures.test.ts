// Checks that the hand-written types describe what the database really returns,
// and that each fixture still shows its scenario's expected result (07 section 8).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import type { GoalItem, GroupPage } from '../../src/lib/api/types.ts'
import { checkInWidgetKeys, goalWidgetKeys } from '../../src/lib/config/compatibility.ts'
import { contracts, fixtureText, scenario, scenarioFiles, scenarios } from '../support/fixtures.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))

// A literal assigned to a type fails on missing, mistyped, and unknown fields.
function typeCheck(source: string) {
  const directory = `${root}node_modules/.tmp/fixture-types/`
  mkdirSync(directory, { recursive: true })
  writeFileSync(`${directory}fixtures.ts`,
    "import type { ContractFixture, ErrorFixture, ScenarioFixture } from '../../../tests/support/fixtureTypes.ts'\n"
    + source)
  writeFileSync(`${directory}tsconfig.json`, JSON.stringify({
    extends: '../../../tsconfig.test.json',
    compilerOptions: { tsBuildInfoFile: './tsbuildinfo' },
    include: ['fixtures.ts'],
  }))
  return spawnSync(process.execPath, [`${root}node_modules/typescript/bin/tsc`, '-p', `${directory}tsconfig.json`],
    { encoding: 'utf8' })
}

test('every fixture matches the frontend types', () => {
  assert.equal(scenarioFiles.length, 27)
  const source = [
    ...scenarioFiles.map((name, index) => `export const s${index + 1}: ScenarioFixture = ${fixtureText(name)}`),
    `export const contracts: ContractFixture = ${fixtureText('contracts.json')}`,
    `export const errors: ErrorFixture = ${fixtureText('errors.json')}`,
  ].join('\n')
  const result = typeCheck(source)
  assert.equal(result.status, 0, result.stdout.slice(0, 4000))
})

test('the type check rejects a shape the types do not describe', () => {
  const [page] = contracts.get_group_page
  const result = typeCheck(`export const wrong: ContractFixture['get_group_page'] = [${
    JSON.stringify({ ...page, invented: true })}]`)
  assert.notEqual(result.status, 0)
  assert.match(result.stdout, /invented/)
})

const pages = (): GroupPage[] => scenarios.flatMap((item) => Object.values(item.pages))
const goals = (page: GroupPage) => [...page.goals, ...page.personal_goals]

function view(number: number, name: string): GroupPage {
  const page = scenario(number).pages[name]
  assert.ok(page, `scenario ${number} has no page "${name}"`)
  return page
}

function goal(number: number, page: string, name: string): GoalItem {
  const found = goals(view(number, page)).find((item) => item.name === name)
  assert.ok(found, `scenario ${number} has no goal "${name}"`)
  return found
}

test('the fixtures cover every widget and community item', () => {
  const checkIn = new Set(pages().flatMap((page) => Object.keys(page.check_in.widgets)))
  const goalWidgets = new Set(pages().flatMap((page) => goals(page).flatMap((item) => Object.keys(item.widgets))))
  assert.deepEqual([...checkIn].sort(), [...checkInWidgetKeys].sort())
  assert.deepEqual([...goalWidgets].sort(), [...goalWidgetKeys].sort())
  const items = new Set(scenarios.flatMap((item) => Object.values(item.feeds ?? {}))
    .flatMap((feed) => feed.items.map((entry) => entry.type)))
  assert.deepEqual([...items].sort(), ['celebration', 'check_in_answer', 'legacy_check_in', 'post'])
})

test('scenarios 1, 2, 9 and 21: what earns a check-in and what is posted', () => {
  assert.equal(view(1, 'reactor').check_in.me.credited, false)
  assert.deepEqual(goals(view(1, 'reactor')), [])
  assert.deepEqual(view(2, 'loggedOnly').check_in.me, { credited: false, answered: false, answer_required: true })
  assert.equal(view(2, 'answered').check_in.me.credited, true)
  assert.equal(view(9, 'notYet').check_in.me.credited, true)
  assert.equal(goal(9, 'notYet', 'Eat to plan').me?.completed, false)
  const feed = scenario(21).feeds!.member.items
  assert.deepEqual(feed.map((item) => item.type), ['check_in_answer'])
})

test('scenarios 3, 4, 14, 15, 23 and 24: group results', () => {
  assert.equal(goal(3, 'owner', 'Read together').widgets.goal_streak_group?.today?.outcome, 'pending')
  assert.equal(goal(3, 'owner', 'Read, most of us').widgets.goal_streak_group?.today?.outcome, 'success')
  const workouts = goal(4, 'member', 'Workouts').widgets
  assert.deepEqual([workouts.combined_attainment?.total, workouts.combined_attainment?.ratio,
    workouts.members_meeting_targets?.met], [13, 0.75, 1])
  const joined = goal(14, 'newcomer', 'Workouts')
  assert.equal(joined.me?.partial, true)
  assert.deepEqual([joined.widgets.accomplishments_group?.total, joined.widgets.members_meeting_targets?.eligible,
    joined.widgets.members_meeting_targets?.met], [17, 4, 4])
  assert.equal(goal(15, 'after', 'Pages').collective?.total, goal(15, 'before', 'Pages').collective?.total)
  assert.deepEqual(goal(15, 'after', 'Pages').widgets.contribution_breakdown?.former, { amount: 4 })
  assert.equal(goal(23, 'owner', 'Stretch').widgets.goal_streak_group?.today?.outcome, 'neutral')
  assert.equal(goal(23, 'owner', 'Stretch').widgets.combined_attainment?.ratio, null)
  assert.equal(goal(24, 'member', 'Kilometres').collective?.state, 'achieved')
  assert.equal(goal(24, 'member', 'Kilometres').widgets.goal_streak_group?.today?.outcome, 'pending')
})

test('scenarios 5, 7, 11, 12 and 26: totals and campaigns', () => {
  assert.equal(goal(5, 'member', 'Daily reading').collective?.state, 'achieved')
  assert.equal(scenario(5).records!.achieving.achieved_goal_ids.length, 1)
  assert.equal(goal(7, 'member', 'Emergency fund').me?.actual, 600)
  assert.equal(goal(11, 'running', 'Weekly miles').me?.actual, 9)
  assert.equal(goal(11, 'running', '50-mile sprint').collective?.total, 5)
  assert.equal(scenario(11).feeds!.member.items.filter((item) => item.type === 'celebration').length, 1)
  assert.equal(goal(12, 'member', 'Weekly miles').me?.actual, 0)
  assert.equal(goal(26, 'done', 'Visit the garden').me?.completed, true)
})

test('scenarios 6, 18, 19, 20 and 27: composition inputs', () => {
  assert.ok(view(6, 'other').personal_goals.every((item) => !item.can_participate && !item.can_manage))
  assert.ok(view(18, 'minimum').goals.every((item) => Object.keys(item.widgets).length === 0))
  assert.deepEqual(Object.keys(view(19, 'owner').check_in.widgets), ['participation_current'])
  assert.deepEqual(view(20, 'owner').goals.map((item) => Object.keys(item.widgets)),
    [['completion_calendar'], ['accomplishments_group'], ['measurement_history']])
  assert.deepEqual(view(27, 'featured').goals.map((item) => item.featured), [false, true])
  assert.deepEqual(view(27, 'cleared').goals.map((item) => item.featured), [false, false])
})

test('scenarios 8, 13, 16, 17, 22 and 25: periods and boundaries', () => {
  // An unscheduled day has no period, and says when the next one opens.
  const offDay = view(8, 'offDay').check_in
  assert.equal(offDay.period, null)
  assert.equal(offDay.next_opens_at, view(8, 'nextDay').check_in.period?.opens_at)
  assert.equal(view(8, 'nextDay').check_in.next_opens_at, null)
  assert.equal(goal(13, 'firstCycle', 'Daily walk').me?.period?.date, '2027-01-15')
  assert.equal(goal(13, 'secondCycle', 'Daily walk').me?.period?.date, '2027-02-14')
  assert.equal(view(16, 'changeDay').check_in.period?.closes_at, '2027-03-15T05:00:00+00:00')
  assert.equal(goal(17, 'member', 'Practice sessions').me?.partial, true)
  assert.ok(view(22, 'beforeMidnight').pin)
  assert.equal(view(22, 'afterMidnight').pin, null)
  assert.equal(view(22, 'afterMidnight').goals[0].can_participate, false)
  assert.equal(scenario(25).histories!.newcomer.periods[0].outcome, 'neutral')
  assert.equal(scenario(10).pages.member.goals[0].rhythm, null)
})
