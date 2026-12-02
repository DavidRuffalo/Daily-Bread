import type { WeeklyPeriod } from './weeklyCheckIns'

export const statusLabels = { on_track: 'On track', needs_support: 'Need support' }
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

export const feedLimit = 20

// Newest first, ties broken by id, keeping the latest feedLimit check-ins.
export function withCheckIn(current: CheckIn[], added: CheckIn): CheckIn[] {
  return [added, ...current.filter((checkIn) => checkIn.id !== added.id)]
    .sort((first, second) => second.created_at.localeCompare(first.created_at) || second.id.localeCompare(first.id))
    .slice(0, feedLimit)
}
