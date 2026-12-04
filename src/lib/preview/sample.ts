// Turns a configuration draft into a group page with made-up activity, so
// previews can draw the real page before anything exists.
import type {
  GoalItem, GoalWidgets, GroupPage, LocalDate, MemberStatus, Method, Rhythm,
} from '../api/types.ts'
import { goalWidgetKeys } from '../config/compatibility.ts'
import type { GroupDraft } from '../config/draft.ts'
import { orderedGoals } from '../config/draft.ts'
import {
  asNumber, effectiveGoal, fittingWidgets, sourcesOf, type GoalDraft, type GoalSource,
} from '../config/goalDraft.ts'
import { addDays, weekdayIndex } from '../page/format.ts'

const names = [null, 'Sam', 'Alex', 'Riley']
const people = names.map((name, index) => ({ display_name: name ?? 'You', is_you: index === 0 }))
const noon = (date: LocalDate) => `${date}T12:00:00+00:00`
const round = (value: number) => Math.round(value * 10) / 10

const step: Record<Rhythm, number> = { daily: 1, weekly: 7, every_30_days: 30, one_time: 1 }

// A week starts on Monday; the others are shown starting today.
function period(today: LocalDate, rhythm: Rhythm) {
  const date = rhythm === 'weekly' ? addDays(today, -weekdayIndex(today)) : today
  return {
    date, opens_at: noon(date),
    // Just after noon on the last day, so it reads as that day in any zone.
    closes_at: rhythm === 'one_time' ? null : noon(addDays(date, step[rhythm] - 1)),
  }
}

function amounts(goal: GoalDraft, method: Method, rhythm: Rhythm) {
  const typed = asNumber(goal.target)
  const fixed = method === 'complete' && (rhythm === 'daily' || rhythm === 'one_time')
  const fallback = method === 'complete' ? (rhythm === 'weekly' ? 3 : 20) : method === 'add' ? 10 : 100
  const target = fixed ? 1 : typed ?? fallback
  if (method === 'update') {
    const falling = goal.direction === 'decrease'
    const spread = Math.abs(target) * 0.4 || 10
    const baseline = round(falling ? target + spread : target - spread)
    return { target, baseline, actual: round(baseline + (target - baseline) * 0.6), ratio: 0.6 }
  }
  const actual = method === 'add' ? round(target * 0.6) : Math.max(0, Math.ceil(target * 0.6) - 1)
  return { target, baseline: null, actual, ratio: target ? actual / target : 0 }
}

export function sampleGoal(goal: GoalDraft, sources: GoalSource[], today: LocalDate, featured = false): GoalItem | null {
  const e = effectiveGoal(goal, sources)
  if (!e.method) return null
  const method = e.method
  const unit = method === 'complete' ? null : e.unit || 'units'
  const rhythm = e.rhythm
  const own = rhythm ? amounts(goal, method, rhythm) : null
  const collectiveTarget = e.collectiveRhythm
    ? asNumber(goal.collectiveTarget) ?? (method === 'complete' ? 50 : 100) : 0
  const total = method === 'complete' ? Math.floor(collectiveTarget * 0.6) : round(collectiveTarget * 0.6)
  const periods = rhythm ?? e.collectiveRhythm ?? 'daily'
  const back = (index: number) => addDays(today, -index * step[periods === 'one_time' ? 'weekly' : periods])
  const ownTarget = own?.target ?? 0

  const members: MemberStatus[] = people.map((person, index) => ({
    ...person, expected: true, met: index % 2 === 1, state: index % 2 === 1 ? 'met' : 'in_progress',
    actual: index % 2 === 1 ? ownTarget : own?.actual ?? 0, target: ownTarget,
  }))
  const unitTotal = method === 'complete' ? 1 : ownTarget / 4 || 1
  const widgets: GoalWidgets = {}
  const selected = new Set(fittingWidgets(goal, sources))
  for (const key of goalWidgetKeys.filter((item) => selected.has(item))) {
    switch (key) {
      case 'completion_calendar':
        widgets[key] = {
          from: addDays(today, -40), to: today,
          dates: Array.from({ length: 40 }, (_, index) => addDays(today, -40 + index)).filter((_, index) => index % 4 !== 2),
        }
        break
      case 'goal_streak_personal':
        widgets[key] = { current: 3, longest: 5, today: { outcome: 'pending' } }
        break
      case 'goal_streak_group':
        widgets[key] = {
          current: 2, longest: 4, basis: e.individual ? 'members' : 'collective',
          threshold: e.individual ? goal.groupThreshold : null,
          today: e.individual
            ? { outcome: 'pending', provisional: true, eligible: 4, required: Math.ceil(goal.groupThreshold * 0.04), actual: 2 }
            : { outcome: 'pending', provisional: true, eligible: null, required: collectiveTarget, actual: total },
        }
        break
      case 'accomplishments_personal':
        widgets[key] = { total: Math.round(unitTotal * 18), unit }
        break
      case 'accomplishments_group':
        widgets[key] = { total: Math.round(unitTotal * 64), unit }
        break
      case 'combined_attainment':
        widgets[key] = {
          numerator: 3, denominator: 4, ratio: 0.75, total: round((own?.actual ?? 0) * 3), eligible: 4, met: 2, unit,
        }
        break
      case 'members_meeting_targets':
        widgets[key] = { eligible: 4, met: 2, members, former: null }
        break
      case 'contribution_breakdown':
        widgets[key] = {
          total, unit, former: null,
          members: people.map((person, index) => ({ ...person, amount: round(total * [0.4, 0.3, 0.2, 0.1][index]) })),
        }
        break
      case 'measurement_history':
        widgets[key] = {
          unit: unit ?? 'units', direction: goal.direction || 'increase', target: ownTarget, baseline: own?.baseline ?? null,
          entries: [0, 0.2, 0.15, 0.45, 0.6].map((part, index) => ({
            local_date: back(4 - index), occurred_at: noon(back(4 - index)),
            value: round((own?.baseline ?? 0) + (ownTarget - (own?.baseline ?? 0)) * part),
          })),
        }
        break
      case 'progress_history_personal':
        widgets[key] = {
          periods: [5, 4, 3, 2, 1, 0].map((index) => {
            const met = index > 0 && index !== 3
            const actual = met ? ownTarget : own?.actual ?? 0
            return { period_date: back(index), target: ownTarget, actual, met, state: met ? 'met' : 'in_progress' }
          }),
        }
        break
      case 'collective_milestone_detail':
        widgets[key] = {
          total, target: collectiveTarget, ratio: 0.6, unit, achieved_at: null, closes_at: null,
          daily: [4, 3, 2, 1, 0].map((index) => ({ local_date: addDays(today, -index * 2), amount: round(total / 5) })),
        }
        break
    }
  }

  return {
    id: goal.id, kind: goal.kind, scope: goal.scope, name: goal.name.trim() || 'Name your goal', method,
    participation: e.participation, rhythm, collective_rhythm: e.collectiveRhythm, personalized: e.personalized,
    unit, direction: method === 'update' ? goal.direction || 'increase' : null,
    deadline_date: e.canDeadline && goal.deadlineDate ? goal.deadlineDate : null,
    activated_at: noon(addDays(today, -40)), archived_at: null, revision: 1, featured,
    response: {
      mode: e.linked ? 'none' : goal.responseMode,
      prompt: e.linked || goal.responseMode === 'none' ? null
        : goal.responsePrompt.trim() || `How did "${goal.name.trim() || 'it'}" go?`,
    },
    source: e.source ? { id: e.source.id, name: e.source.name } : null,
    creator: goal.scope === 'personal' ? { member_id: 'preview', display_name: 'You', is_you: true } : null,
    can_participate: !e.linked, can_manage: false, definition: null,
    me: own && rhythm ? {
      completed: false, reported_incomplete_today: false, records: [],
      period: period(today, rhythm), partial: false, target: own.target, actual: own.actual, met: false,
      state: 'in_progress', report: 'in_progress', baseline: own.baseline,
      ratio: method === 'update' ? own.ratio : own.target ? own.actual / own.target : 0,
      pending_target: null, can_set_target: false,
    } : e.linked ? null : { completed: false, reported_incomplete_today: false, records: [] },
    collective: e.collectiveRhythm ? {
      period: period(today, e.collectiveRhythm), partial: false, target: collectiveTarget, total,
      ratio: 0.6, state: 'open', achieved_at: null, pending_target: null, my_contribution: round(total * 0.4),
    } : null,
    widgets,
  }
}

export function samplePage(draft: GroupDraft, today: LocalDate, timeZone: string): GroupPage {
  const sources = sourcesOf(draft.goals)
  const items = orderedGoals(draft.goals).flatMap((goal) =>
    sampleGoal(goal, sources, today, goal.id === draft.featuredGoalId) ?? [])
  const { checkIn } = draft
  const selected = new Set(checkIn.widgets)
  const guided = checkIn.mode === 'guided'
  return {
    server_now: noon(today), time_zone: timeZone, today,
    group: {
      id: draft.groupId, name: draft.name.trim() || 'Your group', description: draft.description.trim(),
      icon_key: draft.iconKey, banner_key: draft.bannerKey, banner_focus_y: draft.bannerFocusY, member_count: 4,
    },
    viewer: { role: 'owner', can_manage: true, can_create_personal_goal: draft.personalGoalsAllowed },
    check_in: {
      schedule: checkIn.schedule, weekday_mask: checkIn.schedule === 'weekdays' ? checkIn.weekdayMask : null,
      mode: checkIn.mode,
      question: guided ? checkIn.question.trim() || 'Your question appears here' : null,
      period: { ...period(today, checkIn.schedule === 'weekly' ? 'weekly' : 'daily'), closes_at: noon(addDays(today, 1)), partial: false },
      next_opens_at: null,
      me: { credited: false, answer_required: guided, answered: false },
      pending_change: null,
      widgets: {
        ...(selected.has('participation_current') && {
          participation_current: {
            period_date: today, eligible: 4, credited: 2,
            members: people.map((person, index) => ({ ...person, expected: true, credited: index % 2 === 1 })),
          },
        }),
        ...(selected.has('checkin_streak_personal') && {
          checkin_streak_personal: { current: 4, longest: 9, today: { outcome: 'pending' as const } },
        }),
        ...(selected.has('checkin_streak_group') && {
          checkin_streak_group: {
            current: 2, longest: 6, threshold: checkIn.groupThreshold,
            today: { outcome: 'pending' as const, provisional: true, eligible: 4, required: Math.ceil(checkIn.groupThreshold * 0.04), actual: 2 },
          },
        }),
        ...(selected.has('checkin_total_personal') && { checkin_total_personal: { total: 14 } }),
        ...(selected.has('checkin_total_group') && { checkin_total_group: { total: 52 } }),
      },
    },
    goals: items.filter((goal) => goal.scope === 'shared'),
    personal_goals: items.filter((goal) => goal.scope === 'personal'),
    pin: null,
    revisions: { config_revision: 1 },
  }
}
