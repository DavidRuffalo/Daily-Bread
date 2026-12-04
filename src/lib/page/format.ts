// Dates and wording for the group page. Everything is shown in the group's time
// zone; the device's zone never decides which day or week something belongs to.
import type { CheckInState, CheckInVersion, Instant, LocalDate, Schedule } from '../api/types.ts'

const language = 'en-US'
export const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

// A LocalDate has no time zone, so it is formatted at noon UTC.
function atNoon(date: LocalDate): Date {
  return new Date(`${date}T12:00:00Z`)
}

export function formatDate(date: LocalDate, options: Intl.DateTimeFormatOptions = {
  weekday: 'short', month: 'short', day: 'numeric',
}): string {
  return new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' }).format(atNoon(date))
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const value = atNoon(date)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

// 0 is Monday, matching weekday_mask.
export function weekdayIndex(date: LocalDate): number {
  return (atNoon(date).getUTCDay() + 6) % 7
}

const dayFormats = new Map<string, Intl.DateTimeFormat>()

export function localDateOf(instant: Instant | number, zone: string): LocalDate {
  let format = dayFormats.get(zone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    dayFormats.set(zone, format)
  }
  return format.format(new Date(instant))
}

export function formatTime(instant: Instant, zone: string): string {
  return new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit', timeZone: zone })
    .format(new Date(instant))
}

export function formatDateTime(instant: Instant, zone: string): string {
  return `${formatDate(localDateOf(instant, zone), { month: 'short', day: 'numeric' })}, ${formatTime(instant, zone)}`
}

export function dayLabel(date: LocalDate, today: LocalDate): string {
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  return formatDate(date, date.slice(0, 4) === today.slice(0, 4)
    ? { weekday: 'long', month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' })
}

// The first day a later instant falls on: "tomorrow" or "Friday, Dec 4".
export function upcomingDay(instant: Instant, today: LocalDate, zone: string): string {
  const date = localDateOf(instant, zone)
  if (date === today) return 'later today'
  if (date === addDays(today, 1)) return 'tomorrow'
  return formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })
}

export function weekdayList(mask: number): string {
  return weekdayNames.filter((_, day) => mask & (1 << day)).join(', ')
}

export function scheduleLabel(schedule: Schedule, mask: number | null): string {
  if (schedule === 'daily') return 'Daily'
  if (schedule === 'weekly') return 'Weekly'
  return weekdayList(mask ?? 0)
}

export function streakUnit(schedule: Schedule, count: number): string {
  const unit = schedule === 'weekly' ? 'week' : schedule === 'daily' ? 'day' : 'check-in day'
  return count === 1 ? unit : `${unit}s`
}

export function periodWord(schedule: Schedule): 'today' | 'this week' {
  return schedule === 'weekly' ? 'this week' : 'today'
}

export function pendingChangeText(change: CheckInVersion, today: LocalDate, zone: string): string {
  const schedule = change.schedule === 'weekdays'
    ? `check-ins on ${weekdayList(change.weekday_mask ?? 0)}`
    : `${change.schedule} check-ins`
  const mode = change.mode === 'guided' ? 'with a question' : 'with one tap'
  const date = localDateOf(change.effective_from, zone)
  const start = date === addDays(today, 1) ? 'tomorrow' : formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })
  return `From ${start}: ${schedule}, ${mode}.`
}

// "This week ends Sunday" tells a weekly group how long it has.
export function periodHeading(checkIn: CheckInState): string {
  if (!checkIn.period) return 'No check-in today'
  if (checkIn.schedule !== 'weekly') return 'Today’s check-in'
  return 'This week’s check-in'
}

export function displayName(name: string | null | undefined): string {
  return name?.trim() || 'Group member'
}

export function initials(name: string | null | undefined): string {
  const letters = displayName(name).split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0] ?? '')
  return letters.join('').toUpperCase() || '?'
}

export function count(value: number, noun: string, plural = `${noun}s`): string {
  return `${value} ${value === 1 ? noun : plural}`
}
