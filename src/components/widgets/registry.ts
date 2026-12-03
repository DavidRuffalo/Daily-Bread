// What each check-in widget is, shared by the group page and, later, the
// galleries and previews. Goal widgets join in F4.
import type { CheckInWidgetKey } from '../../lib/config/compatibility.ts'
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
