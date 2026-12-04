// Past check-in periods laid out as weeks starting Monday.
import type { CheckInHistory, LocalDate } from '../api/types.ts'
import { addDays, localDateOf, weekdayIndex } from './format.ts'

export type Period = CheckInHistory['periods'][number]
export type DayState = 'checked' | 'missed' | 'neutral' | 'open' | 'none'
export type Day = { date: LocalDate; state: DayState; period: Period | null }
// Days outside the loaded range are null.
export type Week = { start: LocalDate; days: (Day | null)[] }

export function periodState(period: Period): DayState {
  if (period.credited) return 'checked'
  if (period.outcome === 'pending') return 'open'
  if (period.outcome === 'fail') return 'missed'
  return 'neutral'
}

export function lastDate(period: Period, zone: string): LocalDate {
  return localDateOf(Date.parse(period.closes_at) - 1, zone)
}

export function isWeekly(period: Period, zone: string): boolean {
  return lastDate(period, zone) !== period.period_date
}

// Adds an earlier page. A week crossing the boundary arrives in both.
export function joinHistory(current: CheckInHistory, earlier: CheckInHistory): CheckInHistory {
  const periods = new Map([...earlier.periods, ...current.periods].map((period) => [period.period_date, period]))
  return {
    ...current,
    from: earlier.from < current.from ? earlier.from : current.from,
    periods: [...periods.values()].sort((a, b) => a.period_date.localeCompare(b.period_date)),
  }
}

export function calendar(history: CheckInHistory, zone: string): Week[] {
  const covered = new Map<LocalDate, Period>()
  for (const period of history.periods) {
    const last = lastDate(period, zone)
    for (let date = period.period_date; date <= last; date = addDays(date, 1)) covered.set(date, period)
  }
  const from = history.from > history.first_date ? history.from : history.first_date
  const weeks: Week[] = []
  for (let start = addDays(from, -weekdayIndex(from)); start <= history.to; start = addDays(start, 7)) {
    weeks.push({
      start,
      days: Array.from({ length: 7 }, (_, offset) => {
        const date = addDays(start, offset)
        if (date < from || date > history.to) return null
        const period = covered.get(date) ?? null
        return { date, period, state: period ? periodState(period) : 'none' }
      }),
    })
  }
  return weeks
}

export function tally(periods: Period[]): { checked: number; counted: number } {
  const counted = periods.filter((period) => period.credited || period.outcome === 'fail')
  return { checked: counted.filter((period) => period.credited).length, counted: counted.length }
}
