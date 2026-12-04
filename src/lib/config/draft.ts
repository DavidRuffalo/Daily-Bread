// What someone is configuring, before it is saved. Numbers stay strings until
// serialized, and values hidden by another choice are kept so switching back
// restores them.
import type {
  CheckInMode, CheckInSettingsInput, GroupConfig, GroupConfigInput, GroupSettingsInput, Schedule,
} from '../api/types.ts'
import { defaultBannerKey, defaultIconKey, toBannerKey, toIconKey } from '../identity.ts'
import type { BannerKey, IconKey } from '../identity.ts'
import { checkInWidgetKeys } from './compatibility.ts'
import type { CheckInWidgetKey } from './compatibility.ts'
import { defaultCheckInWidgets } from './defaults.ts'
import { serializeGoal, sourcesOf } from './goalDraft.ts'
import type { GoalDraft } from './goalDraft.ts'

export type IdentityDraft = {
  name: string
  description: string
  iconKey: IconKey
  bannerKey: BannerKey
  bannerFocusY: number
}

export type CheckInDraft = {
  schedule: Schedule
  // Bit 0 is Monday.
  weekdayMask: number
  mode: CheckInMode
  question: string
  groupThreshold: number
  widgets: CheckInWidgetKey[]
}

export type GroupDraft = IdentityDraft & {
  groupId: string
  checkIn: CheckInDraft
  personalGoalsAllowed: boolean
  goals: GoalDraft[]
  featuredGoalId: string | null
}

export function newGroupDraft(groupId: string): GroupDraft {
  return {
    groupId, name: '', description: '', iconKey: defaultIconKey, bannerKey: defaultBannerKey, bannerFocusY: 50,
    checkIn: {
      schedule: 'daily', weekdayMask: 0, mode: 'quick', question: '', groupThreshold: 100,
      widgets: [...defaultCheckInWidgets],
    },
    personalGoalsAllowed: false, goals: [], featuredGoalId: null,
  }
}

// Adds or removes a widget, keeping the canonical order.
export function toggled<T extends string>(order: readonly T[], selected: readonly T[], key: T): T[] {
  const next = new Set(selected)
  if (!next.delete(key)) next.add(key)
  return order.filter((item) => next.has(item))
}

// The list with one item a place earlier or later.
export function moved<T>(list: T[], index: number, by: -1 | 1): T[] {
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(index + by, 0, item)
  return next
}

export function identityPatch(draft: IdentityDraft): GroupSettingsInput {
  return {
    name: draft.name.trim(), description: draft.description.trim(), icon_key: draft.iconKey,
    banner_key: draft.bannerKey, banner_focus_y: draft.bannerFocusY,
  }
}

export function checkInInput(draft: CheckInDraft): CheckInSettingsInput {
  const question = draft.question.trim()
  return {
    schedule: draft.schedule,
    weekday_mask: draft.schedule === 'weekdays' ? draft.weekdayMask : undefined,
    mode: draft.mode,
    question: draft.mode === 'guided' && question ? question : undefined,
    group_threshold: draft.groupThreshold,
    widgets: checkInWidgetKeys.filter((key) => draft.widgets.includes(key)),
  }
}

// The configuration a new group is created from. Sprints follow their sources,
// and a sprint whose source was removed is left out.
export function groupConfig(draft: GroupDraft, timeZone: string): GroupConfigInput {
  const sources = sourcesOf(draft.goals)
  const ordered = orderedGoals(draft.goals)
  const featured = ordered.some((goal) => goal.id === draft.featuredGoalId) ? draft.featuredGoalId : null
  return {
    ...identityPatch(draft),
    name: draft.name.trim(),
    time_zone: timeZone,
    personal_goals_allowed: draft.personalGoalsAllowed,
    check_in: checkInInput(draft.checkIn),
    ...(ordered.length && {
      goals: ordered.map((goal) => ({ id: goal.id, ...serializeGoal(goal, sources) })),
      featured_goal_id: featured,
    }),
  }
}

export function orderedGoals(goals: GoalDraft[]): GoalDraft[] {
  const others = goals.filter((goal) => goal.kind !== 'linked_campaign')
  const present = new Set(others.map((goal) => goal.id))
  return [...others, ...goals.filter((goal) => goal.kind === 'linked_campaign' && present.has(goal.sourceGoalId))]
}

// Editors show what will apply: a pending version if there is one.
export function draftFromConfig(config: GroupConfig): GroupDraft {
  const { check_in: checkIn } = config
  const version = checkIn.pending ?? checkIn.current
  return {
    groupId: config.group_id,
    name: config.name,
    description: config.description,
    iconKey: toIconKey(config.icon_key),
    bannerKey: toBannerKey(config.banner_key),
    bannerFocusY: config.banner_focus_y,
    checkIn: {
      schedule: version.schedule, weekdayMask: version.weekday_mask ?? 0, mode: version.mode,
      question: checkIn.question ?? '', groupThreshold: version.group_threshold, widgets: checkIn.widgets,
    },
    personalGoalsAllowed: config.personal_goals_allowed,
    goals: [],
    featuredGoalId: config.featured_goal_id,
  }
}
