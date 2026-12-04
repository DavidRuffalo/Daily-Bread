// What the configuration editors keep, send, and refuse.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { GoalDefinitionView } from '../../src/lib/api/types.ts'
import { groupConfig, moved, newGroupDraft } from '../../src/lib/config/draft.ts'
import {
  changeGoal, draftFromDefinition, newGoalDraft, serializeEdit, serializeGoal, sourcesOf,
} from '../../src/lib/config/goalDraft.ts'
import { goalProblems, groupProblems } from '../../src/lib/config/problems.ts'
import { samplePage } from '../../src/lib/preview/sample.ts'

const json = (value: unknown) => JSON.parse(JSON.stringify(value))
const miles = () => changeGoal(newGoalDraft('a', 'shared'), { name: ' Miles ', method: 'add', unit: 'miles', target: '1,000' }, [])

test('a group needs only a name, and sends its shown defaults', () => {
  const draft = { ...newGroupDraft('g'), name: ' Just a name ' }
  assert.deepEqual(groupProblems(draft), [])
  assert.deepEqual(json(groupConfig(draft, 'America/Chicago')), {
    name: 'Just a name', description: '', icon_key: 'sprout', banner_key: 'default', banner_focus_y: 50,
    time_zone: 'America/Chicago', personal_goals_allowed: false,
    check_in: { schedule: 'daily', mode: 'quick', group_threshold: 100, widgets: ['participation_current'] },
  })
})

test('hidden choices are kept in the draft and left out of what is sent', () => {
  const draft = { ...newGroupDraft('g'), name: 'Days' }
  draft.checkIn = { ...draft.checkIn, schedule: 'daily', weekdayMask: 9, mode: 'quick', question: 'Kept?' }
  const sent = json(groupConfig(draft, 'UTC')).check_in
  assert.equal('weekday_mask' in sent || 'question' in sent, false)
  draft.checkIn = { ...draft.checkIn, schedule: 'weekdays', mode: 'guided' }
  assert.deepEqual([json(groupConfig(draft, 'UTC')).check_in.weekday_mask, draft.checkIn.question], [9, 'Kept?'])

  const together = changeGoal(miles(), { participation: 'collective', collectiveTarget: '50' }, [])
  const definition = json(serializeGoal(together, []))
  assert.equal('target' in definition || 'rhythm' in definition, false)
  assert.equal(together.target, '1,000')
  assert.equal(serializeGoal(miles(), []).target, 1000)
  assert.equal(serializeGoal(miles(), []).name, 'Miles')
})

test('widgets follow the defaults until someone chooses, then only misfits drop', () => {
  const added = miles()
  assert.deepEqual(added.widgets, ['accomplishments_group'])
  assert.equal(added.rhythm, 'weekly')
  const chosen = changeGoal(added, { widgets: ['accomplishments_group', 'goal_streak_personal'] }, [])
  const completed = changeGoal(chosen, { method: 'complete' }, [])
  assert.deepEqual(serializeGoal(completed, []).widgets, ['goal_streak_personal', 'accomplishments_group'])
  // Every widget can be deselected, and stays so.
  const none = changeGoal(chosen, { widgets: [] }, [])
  assert.deepEqual(serializeGoal(changeGoal(none, { method: 'complete' }, []), []).widgets, [])
  // A measurement is suggested as one-time, where no streak or total fits.
  const measured = changeGoal(chosen, { method: 'update' }, [])
  assert.deepEqual([measured.rhythm, serializeGoal(measured, []).widgets], ['one_time', []])
})

test('sprints are sent after their sources and dropped without one', () => {
  const source = miles()
  const sprint = changeGoal(newGoalDraft('s', 'sprint', 'a'), { name: 'Push', collectiveTarget: '30' }, sourcesOf([source]))
  const draft = { ...newGroupDraft('g'), name: 'Run', goals: [sprint, source], featuredGoalId: 's' }
  assert.deepEqual(groupConfig(draft, 'UTC').goals!.map((goal) => goal.id), ['a', 's'])
  assert.equal(groupConfig(draft, 'UTC').featured_goal_id, 's')
  assert.equal('goals' in groupConfig({ ...draft, goals: [sprint] }, 'UTC'), false)
  assert.deepEqual(moved(['a', 'b', 'c'], 2, -1), ['a', 'c', 'b'])
})

test('missing and impossible values are named by field', () => {
  const paths = (goal: ReturnType<typeof miles>) => goalProblems(goal, [], '2026-12-03').map((item) => item.path)
  assert.deepEqual(paths(newGoalDraft('n', 'shared')), ['name', 'method'])
  assert.deepEqual(paths({ ...miles(), unit: '', target: '-1' }), ['unit', 'target'])
  const weekly = changeGoal(miles(), { method: 'complete', rhythm: 'weekly', target: '8' }, [])
  assert.deepEqual(paths(weekly), ['target'])
  const late = changeGoal(miles(), { rhythm: 'one_time', deadlineDate: '2026-12-01' }, [])
  assert.deepEqual(paths(late), ['deadline_date'])
  const guided = { ...newGroupDraft('g'), name: 'Q' }
  guided.checkIn = { ...guided.checkIn, mode: 'guided', schedule: 'weekdays' }
  assert.deepEqual(groupProblems(guided).map((item) => item.path), ['check_in.weekday_mask', 'check_in.question'])
})

test('an edit starts from what will apply and says what to clear', () => {
  const stored: GoalDefinitionView = {
    id: 'a', revision: 2, draft: false, kind: 'goal', scope: 'shared', name: 'Miles', method: 'add',
    participation: 'individual', rhythm: 'weekly', personalized: false, unit: 'miles', target: 10, group_threshold: 100,
    response_mode: 'none', widgets: [],
    pending_targets: [{ timeline: 'individual', target: 12, group_threshold: 75, effective_from: '2026-12-07T06:00:00Z' }],
  }
  const draft = draftFromDefinition(stored)
  assert.deepEqual([draft.target, draft.groupThreshold], ['12', 75])
  const once = changeGoal(draft, { rhythm: 'one_time', responseMode: 'optional' }, [])
  assert.deepEqual([serializeEdit(once, []).deadline_date, serializeEdit(once, []).response_prompt], ['', ''])
})

test('a preview shows what is configured, and leaves out a goal with no method yet', () => {
  const draft = { ...newGroupDraft('g'), goals: [miles(), newGoalDraft('n', 'shared')], featuredGoalId: 'a' }
  const page = samplePage(draft, '2026-12-03', 'UTC')
  assert.deepEqual(page.goals.map((goal) => [goal.id, goal.featured, goal.collective]), [['a', true, null]])
  assert.deepEqual(Object.keys(page.goals[0].widgets), ['accomplishments_group'])
  assert.equal(page.goals[0].me?.period?.date, '2026-11-30')
})
