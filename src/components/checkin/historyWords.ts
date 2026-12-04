import type { GroupStreakToday } from '../../lib/api/types.ts'
import type { DayState } from '../../lib/page/history.ts'

export const stateLabels: Record<DayState, string> = {
  checked: 'Checked in',
  missed: 'Missed',
  neutral: 'Didn’t count',
  open: 'Still open',
  none: 'No check-in expected',
}

export function groupResult(group: GroupStreakToday): string {
  if (group.outcome === 'neutral') return 'Nobody was expected'
  const tally = `${group.actual} of ${group.eligible}`
  if (group.outcome === 'success') return group.provisional ? `Met so far (${tally})` : `Met (${tally})`
  if (group.outcome === 'fail') return `Not met (${tally})`
  return `Open (${tally}, needs ${group.required})`
}
