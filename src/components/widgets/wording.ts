// The sentences check-in widgets use to state where a period stands.
import type { GroupStreakToday, ParticipationWidget, Schedule, StreakWidget } from '../../lib/api/types.ts'
import { periodWord } from '../../lib/page/format.ts'

export function participationSummary(widget: ParticipationWidget, schedule: Schedule): string {
  if (!widget.period_date) return 'No check-in is expected today.'
  if (widget.eligible === 0) return `Nobody is expected ${periodWord(schedule)} yet.`
  return `${widget.credited} of ${widget.eligible} checked in ${periodWord(schedule)}.`
}

export function personalToday(today: StreakWidget['today'], schedule: Schedule): string {
  if (!today) return 'No check-in is expected today.'
  switch (today.outcome) {
    case 'success': return `Kept up ${periodWord(schedule)}.`
    case 'pending': return `Still open ${periodWord(schedule)}.`
    case 'neutral': return `${periodWord(schedule) === 'today' ? 'Today' : 'This week'} doesn’t count toward your streak.`
    case 'fail': return `Missed ${periodWord(schedule)}.`
  }
}

export function groupToday(today: GroupStreakToday | null, threshold: number): string {
  if (!today) return `No check-in is expected today. Goal: ${threshold}% of members.`
  if (today.outcome === 'neutral') return 'Nobody is expected this period, so the streak rests.'
  const need = `Needs ${today.required} of ${today.eligible}`
  if (today.outcome === 'success') {
    return today.provisional
      ? `Met so far: ${today.actual} of ${today.eligible} (needs ${today.required}).`
      : `Met: ${today.actual} of ${today.eligible}.`
  }
  if (today.outcome === 'fail') return `Not met: ${today.actual} of ${today.eligible}.`
  return `${need} · ${today.actual} so far.`
}
