// What each widget is, shared by the group page and, later, the galleries and
// previews.
import type { CheckInWidgetKey, GoalWidgetKey } from '../../lib/config/compatibility.ts'
import type { TileSize } from '../../lib/page/packTiles.ts'

export type WidgetInfo = { scope: 'you' | 'group'; size: TileSize; title: string; description: string }

export const checkInWidgetInfo: Record<CheckInWidgetKey, WidgetInfo> = {
  participation_current: {
    scope: 'group', size: 'half', title: 'Participation', description: 'Who has checked in this period.',
  },
  checkin_streak_personal: {
    scope: 'you', size: 'compact', title: 'Your streak', description: 'Periods you have kept up in a row.',
  },
  checkin_streak_group: {
    scope: 'group', size: 'compact', title: 'Group streak',
    description: 'Periods in a row that enough of the group checked in.',
  },
  checkin_total_personal: {
    scope: 'you', size: 'compact', title: 'Your check-ins', description: 'Every check-in you have made here.',
  },
  checkin_total_group: {
    scope: 'group', size: 'compact', title: 'Group check-ins', description: 'Every check-in the group has made.',
  },
}

export const goalWidgetInfo: Record<GoalWidgetKey, WidgetInfo> = {
  completion_calendar: {
    scope: 'you', size: 'full', title: 'Calendar', description: 'The days completed in the last ninety.',
  },
  goal_streak_personal: {
    scope: 'you', size: 'compact', title: 'Goal streak', description: 'Goal periods reached in a row.',
  },
  goal_streak_group: {
    scope: 'group', size: 'compact', title: 'Goal streak', description: 'Periods in a row the group reached it.',
  },
  accomplishments_personal: {
    scope: 'you', size: 'compact', title: 'Total', description: 'Everything recorded on this goal.',
  },
  accomplishments_group: {
    scope: 'group', size: 'compact', title: 'Total', description: 'Everything the group has recorded.',
  },
  combined_attainment: {
    scope: 'group', size: 'half', title: 'Attainment', description: 'How much of everyone’s own target is done.',
  },
  members_meeting_targets: {
    scope: 'group', size: 'half', title: 'Who has met it', description: 'Each member against their own target.',
  },
  contribution_breakdown: {
    scope: 'group', size: 'half', title: 'Contributions', description: 'What each member has put in.',
  },
  measurement_history: {
    scope: 'you', size: 'full', title: 'Measurements', description: 'Every reading against the target.',
  },
  progress_history_personal: {
    scope: 'you', size: 'full', title: 'History', description: 'Recent periods against their targets.',
  },
  collective_milestone_detail: {
    scope: 'group', size: 'full', title: 'Progress over time', description: 'How the shared total has grown.',
  },
}
