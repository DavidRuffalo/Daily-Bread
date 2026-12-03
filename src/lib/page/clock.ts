// When a loaded group page goes out of date. Times are compared with the
// server's clock: the delay starts from server_now and counts only elapsed
// time, so a wrong device clock or time zone cannot move a period boundary.
import type { GoalItem, GroupPage, Instant } from '../api/types.ts'
import { addDays, localDateOf } from './format.ts'

const hour = 3_600_000
export const maximumDelay = 6 * hour
export const minimumDelay = 1_000
// Wake just after a boundary, never just before it.
const margin = 500

// The first instant after `from` that falls on a later date in the zone. Found
// by bisection, so daylight-saving days of 23 or 25 hours need no special case.
export function nextMidnight(from: number, zone: string): number {
  const today = localDateOf(from, zone)
  const tomorrow = addDays(today, 1)
  let low = from
  let high = from + 49 * hour
  while (high - low > 1000) {
    const middle = low + Math.floor((high - low) / 2)
    if (localDateOf(middle, zone) >= tomorrow) high = middle
    else low = middle
  }
  return Math.round(high / 60_000) * 60_000
}

function goalBoundaries(goal: GoalItem): (Instant | null | undefined)[] {
  return [
    goal.me?.period?.closes_at, goal.collective?.period.closes_at,
    goal.me?.pending_target?.effective_from, goal.collective?.pending_target?.effective_from,
  ]
}

// The earliest moment after server_now at which the page may show something
// else. Midnight is always one: day labels and pins change then.
export function nextBoundary(page: GroupPage): number {
  const now = Date.parse(page.server_now)
  const candidates = [
    page.check_in.period?.closes_at,
    // The only check-in boundary on a day that expects none.
    page.check_in.next_opens_at,
    page.check_in.pending_change?.effective_from,
    page.pin?.expires_at,
    ...[...page.goals, ...page.personal_goals].flatMap(goalBoundaries),
  ]
  let earliest = nextMidnight(now, page.time_zone)
  for (const candidate of candidates) {
    const time = candidate ? Date.parse(candidate) : NaN
    if (time > now && time < earliest) earliest = time
  }
  return earliest
}

// Milliseconds to wait before reloading, given how long ago the page arrived.
export function refreshDelay(page: GroupPage, elapsed: number): number {
  const wait = nextBoundary(page) - Date.parse(page.server_now) - elapsed + margin
  return Math.min(maximumDelay, Math.max(minimumDelay, wait))
}

// After failed reloads, wait longer each time rather than hammering the server.
export function retryDelay(failures: number): number {
  return Math.min(5 * 60_000, 5_000 * 2 ** Math.max(0, failures - 1))
}
