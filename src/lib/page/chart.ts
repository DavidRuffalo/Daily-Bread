// The arithmetic behind the goal charts: scales, calendar placement and running
// totals. Drawing lives in components/viz.
import type { LocalDate } from '../api/types.ts'
import { addDays, weekdayIndex } from './format.ts'

export type Domain = { min: number; max: number }

// A value range that holds every value with room above and below. A flat series
// still gets a range, so a single point sits mid-chart.
export function paddedDomain(values: number[]): Domain {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const room = (high - low) * 0.12 || Math.abs(high) * 0.1 || 1
  const min = low - room
  return { min: low >= 0 && min < 0 ? 0 : min, max: high + room }
}

// Where a value falls between the ends of a range, 0 to 1.
export function fraction(value: number, { min, max }: Domain): number {
  if (max === min) return 0.5
  return Math.min(1, Math.max(0, (value - min) / (max - min)))
}

// Positions along an axis by time, so uneven gaps look uneven. Records made at
// one instant are spread evenly instead.
export function timePositions(instants: string[]): number[] {
  const times = instants.map((instant) => Date.parse(instant))
  const first = times[0]
  const span = times[times.length - 1] - first
  if (times.length === 1) return [0.5]
  return times.map((time, index) => span > 0 ? (time - first) / span : index / (times.length - 1))
}

export type CalendarCell = { date: LocalDate; week: number; day: number; done: boolean; today: boolean }

// One cell per date from `from` to `to`, in columns of Monday-start weeks.
export function calendarCells(from: LocalDate, to: LocalDate, dates: LocalDate[]): CalendarCell[] {
  const done = new Set(dates)
  const cells: CalendarCell[] = []
  const offset = weekdayIndex(from)
  for (let date = from, index = 0; date <= to; date = addDays(date, 1), index += 1) {
    cells.push({
      date, week: Math.floor((index + offset) / 7), day: weekdayIndex(date),
      done: done.has(date), today: date === to,
    })
  }
  return cells
}

export function runningTotals<T extends { amount: number }>(days: T[]): (T & { total: number })[] {
  let total = 0
  return days.map((day) => {
    // Amounts have at most four decimals; keep sums that way.
    total = Math.round((total + day.amount) * 10_000) / 10_000
    return { ...day, total }
  })
}

export function share(value: number, target: number): number {
  return target > 0 ? Math.max(0, value / target) : 0
}

export function percent(ratio: number): number {
  // 99.6% is not reached, so never round up into 100.
  const value = Math.round(ratio * 100)
  return ratio < 1 && value === 100 ? 99 : value
}

// The round amount one block stands for, keeping a stack at fifty blocks or fewer.
export function blockSize(total: number): number {
  for (let power = 1; ; power *= 10) {
    for (const step of [1, 2, 5]) {
      if (total / (step * power) <= 50) return step * power
    }
  }
}
