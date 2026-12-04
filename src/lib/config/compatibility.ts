// Which supporting widgets a goal shape allows. Mirrors the SQL functions
// private.goal_widget_keys and private.goal_widget_compatible; the parity test
// (supabase/tests/frontend-parity.mjs) fails on any difference.
import type { GoalKind, GoalScope, Method, Participation, Rhythm } from '../api/types.ts'

// Canonical order, used wherever widgets are listed.
export const goalWidgetKeys = [
  'completion_calendar', 'goal_streak_personal', 'goal_streak_group',
  'accomplishments_personal', 'accomplishments_group', 'combined_attainment',
  'members_meeting_targets', 'contribution_breakdown', 'measurement_history',
  'progress_history_personal', 'collective_milestone_detail',
] as const
export type GoalWidgetKey = (typeof goalWidgetKeys)[number]

export const checkInWidgetKeys = [
  'participation_current', 'checkin_streak_personal', 'checkin_streak_group',
  'checkin_total_personal', 'checkin_total_group',
] as const
export type CheckInWidgetKey = (typeof checkInWidgetKeys)[number]

export type GoalShape = {
  kind: GoalKind
  scope: GoalScope
  method?: Method | null
  participation: Participation
  rhythm?: Rhythm | null
  collective_rhythm?: Rhythm | null
}

const recurring = (rhythm: Rhythm | null | undefined) => rhythm != null && rhythm !== 'one_time'

export function isGoalWidgetCompatible(goal: GoalShape, widget: GoalWidgetKey): boolean {
  const { method, participation } = goal
  const shared = goal.scope === 'shared'
  const linked = goal.kind === 'linked_campaign'
  const counted = method === 'complete' || method === 'add'
  const individualExpectation = participation === 'individual' || participation === 'both'
  const collective = participation === 'collective' || participation === 'both'

  switch (widget) {
    case 'completion_calendar': return method === 'complete' && recurring(goal.rhythm)
    case 'goal_streak_personal': return recurring(goal.rhythm)
    case 'goal_streak_group':
      return shared && (recurring(goal.rhythm)
        || (participation === 'collective' && recurring(goal.collective_rhythm)))
    case 'accomplishments_personal': return counted
    case 'accomplishments_group': return shared && counted
    case 'combined_attainment': return shared && individualExpectation && counted
    case 'members_meeting_targets': return shared && individualExpectation
    case 'contribution_breakdown': return collective || linked
    case 'measurement_history': return method === 'update'
    case 'progress_history_personal': return goal.rhythm != null
    case 'collective_milestone_detail': return collective
  }
}

export function compatibleGoalWidgets(goal: GoalShape): GoalWidgetKey[] {
  return goalWidgetKeys.filter((widget) => isGoalWidgetCompatible(goal, widget))
}
