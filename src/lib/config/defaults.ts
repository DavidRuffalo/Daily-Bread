// Initial widget selections only (07 section 6). Mirrors
// private.default_goal_widgets and the check-in default in the configuration.
import { compatibleGoalWidgets } from './compatibility.ts'
import type { CheckInWidgetKey, GoalShape, GoalWidgetKey } from './compatibility.ts'

export const defaultCheckInWidgets: readonly CheckInWidgetKey[] = ['participation_current']

export function defaultGoalWidgets(goal: GoalShape): GoalWidgetKey[] {
  // Linked campaigns preselect nothing.
  if (goal.kind === 'linked_campaign') return []
  return compatibleGoalWidgets(goal).filter((widget) =>
    widget === 'completion_calendar' || widget === 'measurement_history'
    || widget === 'contribution_breakdown'
    || (widget === 'accomplishments_group' && goal.method === 'add'))
}
