import type { GroupOverview, Instant } from '../api/types.ts'
import { localDateOf } from './format.ts'

// "today" or "this week": a period that ends on a later date is a week.
export function periodNameOf(period: NonNullable<GroupOverview['check_in']['period']>, zone: string): 'today' | 'this week' {
  const last: Instant = new Date(Date.parse(period.closes_at) - 1).toISOString()
  return localDateOf(last, zone) === period.date ? 'today' : 'this week'
}
