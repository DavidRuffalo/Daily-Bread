// Wording and small rules for goals and campaigns. Everything here is derived
// from the goal item the server sends; nothing recomputes progress.
import type {
  ActivityRecord, GoalItem, GroupPage, LocalDate, Method, Participation, Rhythm,
} from '../api/types.ts'
import { addDays, count, displayName, formatDate, localDateOf, upcomingDay } from './format.ts'

// Names of the theme colors that identify each family.
export type GoalAccent = 'checkoff' | 'tally' | 'measure' | 'campaign'
const methodAccents: Record<Method, GoalAccent> = { complete: 'checkoff', add: 'tally', update: 'measure' }

export const goalElementId = (goalId: string) => `goal-${goalId}`

export function isCampaign(goal: Pick<GoalItem, 'kind'>): boolean {
  return goal.kind !== 'goal'
}

// Which family of color and shape a goal belongs to.
export function goalAccent(goal: Pick<GoalItem, 'kind' | 'method'>): GoalAccent {
  return isCampaign(goal) ? 'campaign' : methodAccents[goal.method]
}

export const methodLabels: Record<Method, string> = { complete: 'Check off', add: 'Add up', update: 'Measure' }

export const rhythmLabels: Record<Rhythm, string> = {
  daily: 'Daily', weekly: 'Weekly', every_30_days: 'Every 30 days', one_time: 'One time',
}

export const participationLabels: Record<Participation, string> = {
  individual: 'Each person', collective: 'Together', both: 'Each and together',
}

export function kindLabel(goal: Pick<GoalItem, 'kind' | 'scope'>): string {
  if (goal.kind === 'linked_campaign') return 'Goal sprint'
  if (goal.kind === 'independent_campaign') return 'Challenge'
  return goal.scope === 'personal' ? 'Personal goal' : 'Shared goal'
}

export function creatorLabel(goal: Pick<GoalItem, 'creator'>): string | null {
  if (!goal.creator) return null
  return goal.creator.is_you ? 'Yours' : displayName(goal.creator.display_name)
}

const numbers = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 })

export function formatNumber(value: number): string {
  return numbers.format(value)
}

// Units are the words people typed, so only a plain plural "s" is dropped for
// one of something; anything doubtful is left as written.
function unitFor(value: number, unit: string): string {
  const plain = /[a-z]{2}s$/i.test(unit) && !/(s|i|u|ie|se|xe|che|she)s$/i.test(unit)
  return value === 1 && plain ? unit.slice(0, -1) : unit
}

// "6 miles", "1 mile". Completions have no unit of their own.
export function quantity(value: number, unit: string | null): string {
  return unit ? `${formatNumber(value)} ${unitFor(value, unit)}` : formatNumber(value)
}

export function completions(value: number): string {
  return count(value, 'completion')
}

export function totalOf(value: number, unit: string | null): string {
  return unit ? quantity(value, unit) : completions(value)
}

const short = (date: LocalDate) => formatDate(date, { month: 'short', day: 'numeric' })

// The first and last local dates of a period. The close is exclusive.
export function periodDates(
  period: { date: LocalDate; closes_at: string | null }, zone: string,
): { from: LocalDate; to: LocalDate | null } {
  return {
    from: period.date,
    to: period.closes_at ? localDateOf(Date.parse(period.closes_at) - 1000, zone) : null,
  }
}

export function periodRange(period: { date: LocalDate; closes_at: string | null }, zone: string): string {
  const { from, to } = periodDates(period, zone)
  if (!to) return `Since ${short(from)}`
  return from === to ? short(from) : `${short(from)} to ${short(to)}`
}

// How a current period is named inside a sentence.
export function periodPhrase(rhythm: Rhythm | null): string {
  switch (rhythm) {
    case 'daily': return 'today'
    case 'weekly': return 'this week'
    case 'every_30_days': return 'this cycle'
    default: return 'so far'
  }
}

// Heading for what is happening now: "This week · Jan 11 to Jan 17".
export function periodTitle(
  rhythm: Rhythm | null, period: { date: LocalDate; closes_at: string | null }, zone: string,
): string {
  switch (rhythm) {
    case 'daily': return 'Today'
    case 'weekly': return `This week · ${periodRange(period, zone)}`
    case 'every_30_days': return `This 30-day cycle · ${periodRange(period, zone)}`
    default: return 'Overall'
  }
}

export function deadlineText(goal: Pick<GoalItem, 'deadline_date'>, today: LocalDate): string | null {
  const date = goal.deadline_date
  if (!date) return null
  const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' as const
  const day = formatDate(date, { month: 'short', day: 'numeric', year })
  if (date < today) return `Deadline was ${day}`
  if (date === today) return 'Due today'
  if (date === addDays(today, 1)) return 'Due tomorrow'
  return `Due ${day}`
}

export function directionText(goal: Pick<GoalItem, 'direction' | 'unit'>, target: number): string {
  const aim = goal.direction === 'decrease' ? 'or lower' : 'or higher'
  return `${quantity(target, goal.unit)} ${aim}`
}

// Where the member stands on their own expectation, in one sentence. Null when
// the goal asks nothing of them individually.
export function ownStatus(goal: GoalItem): string | null {
  const me = goal.me
  if (!me?.period) return null
  const when = periodPhrase(goal.rhythm)
  const target = me.target ?? 0
  const actual = me.actual ?? null
  if (me.state === 'not_met') return 'Ended before the target was reached.'
  if (goal.method === 'complete') {
    if (goal.rhythm === 'one_time') return me.met ? 'Completed.' : reportedOr(me.report, 'Not completed yet.')
    if (goal.rhythm === 'daily') return me.met ? 'Done today.' : reportedOr(me.report, 'Not marked yet today.')
    const days = `${formatNumber(actual ?? 0)} of ${count(target, 'day')} ${when}.`
    return me.met ? `Target met: ${days}` : days
  }
  if (goal.method === 'add') {
    const total = actual ?? 0
    const extra = total > target ? ` ${quantity(total - target, goal.unit)} extra.` : ''
    const base = `${formatNumber(total)} of ${quantity(target, goal.unit)} ${when}.`
    return me.met ? `Target met: ${base}${extra}` : base
  }
  if (actual === null) return `No value recorded ${when}.`
  return `${me.met ? 'Target met' : 'Now'}: ${quantity(actual, goal.unit)} ${when}.`
}

function reportedOr(report: string | undefined, fallback: string): string {
  return report === 'reported_incomplete' ? 'Reported “not yet”.' : fallback
}

export function collectiveStatus(goal: GoalItem): string | null {
  const collective = goal.collective
  if (!collective) return null
  const base = `${formatNumber(collective.total)} of ${totalOf(collective.target, goal.unit)}`
  if (collective.state === 'achieved') return `Reached together: ${base}.`
  if (collective.state === 'closed') return `Ended at ${base}.`
  return `${base} together ${periodPhrase(goal.collective_rhythm)}.`
}

// The short result shown when a goal is folded up.
export function goalSummary(goal: GoalItem): string {
  const me = goal.me
  if (me?.period && goal.method === 'update') {
    const now = me.actual === null || me.actual === undefined ? 'No value yet' : quantity(me.actual, goal.unit)
    return `${now} · aiming for ${directionText(goal, me.target ?? 0)}`
  }
  return ownStatus(goal) ?? collectiveStatus(goal) ?? 'In progress.'
}

// A one-time completion, or today's completion of a recurring activity.
export function isDone(goal: GoalItem): boolean {
  return goal.method === 'complete' && goal.me?.completed === true
}

// Why a goal offers the viewer no recording control. Null when it does, or when
// the goal is a sprint, which explains itself.
export function closedReason(goal: GoalItem, today: LocalDate, zone: string): string | null {
  if (goal.kind === 'linked_campaign' && !goal.archived_at && goal.collective?.state === 'open') return null
  if (goal.archived_at) return `Archived on ${short(localDateOf(goal.archived_at, zone))}. Its history is kept.`
  if (goal.can_participate) return null
  if (goal.creator && !goal.creator.is_you) {
    return `Only ${displayName(goal.creator.display_name)} records on this goal.`
  }
  if (goal.collective?.state === 'achieved') return 'Reached. Nothing more to record.'
  if (goal.deadline_date && goal.deadline_date < today) return 'The deadline has passed.'
  if (goal.me?.met && goal.rhythm === 'one_time') return 'Reached. Nothing more to record.'
  return 'This goal is not accepting progress.'
}

export function pendingTargetText(
  goal: GoalItem, pending: { target: number; effective_from: string }, today: LocalDate, zone: string,
): string {
  const amount = goal.method === 'complete' ? count(pending.target, 'day')
    : goal.method === 'update' ? directionText(goal, pending.target)
    : quantity(pending.target, goal.unit)
  const when = upcomingDay(pending.effective_from, today, zone)
  return `Starting ${when === 'later today' ? 'today' : when}: ${amount}.`
}

export function recordText(goal: Pick<GoalItem, 'method' | 'unit'>, record: ActivityRecord): string {
  if (record.kind === 'incomplete') return 'Not yet'
  if (record.kind === 'complete') return 'Done'
  const value = quantity(record.amount ?? 0, goal.unit)
  return record.kind === 'add' ? `+${value}` : value
}

export type ParsedAmount = { value: number } | { error: string }

// Amounts follow the database's rules: finite, at most four decimals, and an
// addition is above zero.
export function parseAmount(text: string, method: Method): ParsedAmount {
  const trimmed = text.trim().replaceAll(',', '')
  if (!trimmed) return { error: 'Enter a number.' }
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) return { error: 'Enter a number.' }
  const value = Number(trimmed)
  if (Math.abs(value) >= 1e12) return { error: 'That number is too large.' }
  if ((trimmed.split('.')[1]?.replace(/0+$/, '').length ?? 0) > 4) return { error: 'Use at most four decimal places.' }
  if (method === 'add' && value <= 0) return { error: 'Enter an amount above zero.' }
  return { value }
}

export function parseTarget(
  text: string, goal: Pick<GoalItem, 'method' | 'rhythm'>,
): ParsedAmount {
  const parsed = parseAmount(text, goal.method === 'update' ? 'update' : 'add')
  if ('error' in parsed || goal.method !== 'complete') return parsed
  const most = goal.rhythm === 'weekly' ? 7 : 30
  return Number.isInteger(parsed.value) && parsed.value <= most
    ? parsed : { error: `Choose a whole number of days from 1 to ${most}.` }
}

// The most recent addition, offered again as one tap.
export function lastAmount(goal: GoalItem): number | null {
  const found = goal.me?.records.find((record) => record.kind === 'add')
  return found?.amount ?? null
}

// Replaces one goal with the item a write returned, wherever it is listed.
export function applyGoal(page: GroupPage, item: GoalItem): GroupPage {
  const swap = (goals: GoalItem[]) => goals.map((goal) => goal.id === item.id
    // Position and feature are the page's own; a write does not move a goal.
    ? { ...item, featured: goal.featured, creator: item.creator ?? goal.creator }
    : goal)
  return { ...page, goals: swap(page.goals), personal_goals: swap(page.personal_goals) }
}

export function findGoal(page: GroupPage, goalId: string): GoalItem | null {
  return [...page.goals, ...page.personal_goals].find((goal) => goal.id === goalId) ?? null
}
