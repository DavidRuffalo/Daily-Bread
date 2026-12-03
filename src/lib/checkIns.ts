import type { WeeklyPeriod } from './weeklyCheckIns'

export const statusLabels = { on_track: 'On track', needs_support: 'Need support' }
export const historyFilterLabels = { all: 'All check-ins', mine: 'My check-ins', needs_support: 'Needs support' }
export type HistoryFilter = keyof typeof historyFilterLabels
export type CheckInStatus = keyof typeof statusLabels

export type CheckIn = {
  id: string
  group_id: string
  user_id: string
  author_name: string
  status: CheckInStatus
  note: string
  prompt: string
  created_at: string
  weekly_period?: WeeklyPeriod | null
}

export function mergeCheckIns(current: CheckIn[], incoming: CheckIn[]): CheckIn[] {
  const byId = new Map(current.map((checkIn) => [checkIn.id, checkIn]))
  for (const checkIn of incoming) byId.set(checkIn.id, checkIn)
  return [...byId.values()].sort((first, second) =>
    Date.parse(second.created_at) - Date.parse(first.created_at)
    || submillisecond(second.created_at) - submillisecond(first.created_at)
    || second.id.localeCompare(first.id),
  )
}

// PostgreSQL retains microseconds, while Date.parse truncates to milliseconds.
function submillisecond(timestamp: string) {
  const fraction = timestamp.match(/\.(\d+)/)?.[1] ?? ''
  return Number(fraction.padEnd(6, '0').slice(3, 6))
}
