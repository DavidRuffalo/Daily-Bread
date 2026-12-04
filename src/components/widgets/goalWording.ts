// The sentences goal widgets use to state where a streak stands.
import type { GoalItem, GoalStreakToday, Rhythm, StreakWidget } from '../../lib/api/types.ts'
import { count } from '../../lib/page/format.ts'
import { formatNumber, periodPhrase, totalOf } from '../../lib/page/goals.ts'

export function goalStreakUnit(rhythm: Rhythm | null, length: number): string {
  const unit = rhythm === 'weekly' ? 'week' : rhythm === 'every_30_days' ? 'cycle' : 'day'
  return length === 1 ? unit : `${unit}s`
}

export function personalStreakStatus(today: StreakWidget['today'], rhythm: Rhythm | null): string {
  if (!today) return 'No period is open.'
  const when = periodPhrase(rhythm)
  switch (today.outcome) {
    case 'success': return `Kept up ${when}.`
    case 'pending': return `Still open ${when}.`
    case 'neutral': return 'This first period can’t break the streak.'
    case 'fail': return `Not reached ${when}.`
  }
}

export function groupStreakStatus(
  goal: Pick<GoalItem, 'unit'>, today: GoalStreakToday | null, basis: 'members' | 'collective', threshold: number | null,
): string {
  if (!today) return 'No period is open.'
  if (basis === 'collective') {
    const so = `${formatNumber(today.actual)} of ${totalOf(today.required, goal.unit)}`
    if (today.outcome === 'success') return `Reached: ${so}.`
    if (today.outcome === 'fail') return `Not reached: ${so}.`
    if (today.outcome === 'neutral') return `${so}. This period can’t break the streak.`
    return `${so} so far.`
  }
  if (today.eligible === 0 || (today.outcome === 'neutral' && !today.eligible)) {
    return 'Nobody is expected this period, so the streak rests.'
  }
  const eligible = today.eligible ?? 0
  const rule = `${threshold ?? 100}% of members`
  if (today.outcome === 'success') {
    return today.provisional
      ? `Met so far: ${today.actual} of ${eligible} (needs ${today.required}).`
      : `Met: ${today.actual} of ${eligible}.`
  }
  if (today.outcome === 'fail') return `Not met: ${today.actual} of ${eligible}.`
  if (today.outcome === 'neutral') return `${count(today.actual, 'member')} so far. This period can’t break the streak.`
  return `Pending: needs ${today.required} of ${eligible} (${rule}) · ${today.actual} so far.`
}
