// The shapes the redesign RPCs return (TD-01 section 15, TD-02 section 11,
// TD-04 section 10). Hand-written; tests/unit/fixtures.test.ts type-checks them
// against output generated from the real functions.
import type { CheckInWidgetKey, GoalWidgetKey } from '../config/compatibility.ts'

export type { CheckInWidgetKey, GoalWidgetKey }

// ISO 8601. A LocalDate (YYYY-MM-DD) is a date in the group's time zone.
export type Instant = string
export type LocalDate = string

export type Role = 'owner' | 'member'
export type Schedule = 'daily' | 'weekly' | 'weekdays'
export type CheckInMode = 'quick' | 'guided'
export type GoalKind = 'goal' | 'linked_campaign' | 'independent_campaign'
export type GoalScope = 'shared' | 'personal'
export type Method = 'complete' | 'add' | 'update'
export type Participation = 'individual' | 'collective' | 'both'
export type Rhythm = 'daily' | 'weekly' | 'every_30_days' | 'one_time'
export type Direction = 'increase' | 'decrease'
export type ResponseMode = 'none' | 'optional' | 'required'
export type ActivityKind = Method | 'incomplete'
export type Outcome = 'success' | 'fail' | 'pending' | 'neutral'
export type Report = 'met' | 'in_progress' | 'reported_incomplete' | 'unreported'
export type CreditSource = 'check_in' | 'check_in_answer' | 'goal_activity' | 'post' | 'reply'

export type FieldError = { path: string; code: string }

// Community ---------------------------------------------------------------

export type Celebration = {
  goal_id: string
  name: string
  kind: GoalKind
  method: Method
  unit: string | null
  target: number
  total: number
}

export type PostView = {
  id: string
  type: 'post' | 'reply' | 'check_in_answer' | 'celebration'
  group_id: string
  parent_id: string | null
  // Celebrations have no author and no body.
  author_name: string | null
  author_is_you: boolean
  body: string | null
  prompt: string | null
  period_date: LocalDate | null
  goal_id: string | null
  celebration: Celebration | null
  created_at: Instant
  reactions: { encourage: { count: number; mine: boolean } }
}

export type LegacyCheckInItem = {
  id: string
  type: 'legacy_check_in'
  author_name: string
  author_is_you: boolean
  status: 'on_track' | 'needs_support'
  body: string
  prompt: string
  weekly_period: { opens_at: Instant; closes_at: Instant; time_zone: string } | null
  created_at: Instant
}

export type FeedItem = (PostView & { replies: PostView[] }) | LegacyCheckInItem
export type FeedCursor = { created_at: Instant; id: string }
export type CommunityFeed = { items: FeedItem[]; next_cursor: FeedCursor | null }
export type ReactionResult = { post_id: string; kind: 'encourage'; active: boolean; count: number }
export type PinResult = { post_id: string; local_date: LocalDate; expires_at: Instant }

// Check-in ----------------------------------------------------------------

export type CheckInVersion = {
  version: number
  effective_from: Instant
  activated_at: Instant
  schedule: Schedule
  // Bit 0 is Monday; set only for the weekdays schedule.
  weekday_mask: number | null
  mode: CheckInMode
  group_threshold: number
}

export type ParticipationWidget = {
  period_date: LocalDate | null
  eligible: number
  credited: number
  members: { display_name: string | null; is_you: boolean; expected: boolean; credited: boolean }[]
}

export type StreakWidget = { current: number; longest: number; today: { outcome: Outcome } | null }

export type GroupStreakToday = {
  outcome: Outcome
  provisional: boolean
  eligible: number
  required: number
  actual: number
}

export type CheckInWidgets = {
  participation_current?: ParticipationWidget
  checkin_streak_personal?: StreakWidget
  checkin_streak_group?: {
    current: number
    longest: number
    threshold: number
    today: GroupStreakToday | null
  }
  checkin_total_personal?: { total: number }
  checkin_total_group?: { total: number }
}

export type CheckInState = {
  schedule: Schedule
  weekday_mask: number | null
  mode: CheckInMode
  question: string | null
  // Null on a day that expects no check-in; next_opens_at then says when one does.
  period: { date: LocalDate; opens_at: Instant; closes_at: Instant; partial: boolean } | null
  next_opens_at: Instant | null
  me: { credited: boolean; answer_required: boolean; answered: boolean }
  pending_change: CheckInVersion | null
  widgets: CheckInWidgets
}

export type CheckInResult = {
  period_date: LocalDate
  credited: true
  source: CreditSource
  credited_at: Instant
  answer: PostView | null
}

export type CheckInHistory = {
  from: LocalDate
  to: LocalDate
  first_date: LocalDate
  periods: {
    period_date: LocalDate
    opens_at: Instant
    closes_at: Instant
    partial: boolean
    credited: boolean
    outcome: Outcome
    group: GroupStreakToday
  }[]
}

// Goals -------------------------------------------------------------------

export type ActivityRecord = {
  id: string
  goal_id: string
  kind: ActivityKind
  amount: number | null
  local_date: LocalDate
  occurred_at: Instant
  response: string | null
  response_prompt: string | null
  voided: boolean
  can_correct: boolean
}

export type GoalPeriod = { date: LocalDate; opens_at: Instant; closes_at: Instant | null }
export type PendingTarget = { target: number; effective_from: Instant }

export type GoalMeBase = {
  completed: boolean
  reported_incomplete_today: boolean
  records: ActivityRecord[]
}

// Present when the goal expects something of each member.
export type GoalMeProgress = {
  period: GoalPeriod
  partial: boolean
  target: number
  actual: number | null
  met: boolean
  state: Report | 'not_met'
  report: Report
  baseline: number | null
  ratio: number | null
  pending_target: PendingTarget | null
  can_set_target: boolean
}

export type GoalMe = GoalMeBase & (GoalMeProgress | Partial<Record<keyof GoalMeProgress, never>>)

export type GoalCollective = {
  period: GoalPeriod
  partial: boolean
  target: number
  total: number
  ratio: number
  state: 'open' | 'achieved' | 'closed'
  achieved_at: Instant | null
  pending_target: PendingTarget | null
  my_contribution: number
}

export type GoalStreakToday = {
  outcome: Outcome
  provisional: boolean
  eligible: number | null
  required: number
  actual: number
}

export type MemberStatus = {
  display_name: string | null
  is_you: boolean
  expected: boolean
  met: boolean
  state: Report
  actual: number | null
  target: number
}

export type GoalWidgets = {
  completion_calendar?: { from: LocalDate; to: LocalDate; dates: LocalDate[] }
  goal_streak_personal?: StreakWidget
  goal_streak_group?: {
    current: number
    longest: number
    basis: 'members' | 'collective'
    threshold: number | null
    today: GoalStreakToday | null
  }
  accomplishments_personal?: { total: number; unit: string | null }
  accomplishments_group?: { total: number; unit: string | null }
  combined_attainment?: {
    numerator: number
    denominator: number
    ratio: number | null
    total: number
    eligible: number
    met: number
    unit: string | null
  }
  members_meeting_targets?: {
    eligible: number
    met: number
    members: MemberStatus[]
    // Members who left after a finished window: counted, not named.
    former: { eligible: number; met: number } | null
  }
  contribution_breakdown?: {
    total: number
    unit: string | null
    members: { display_name: string | null; is_you: boolean; amount: number }[]
    former: { amount: number } | null
  }
  measurement_history?: {
    unit: string
    direction: Direction
    target: number
    baseline: number | null
    entries: { local_date: LocalDate; occurred_at: Instant; value: number }[]
  }
  progress_history_personal?: {
    periods: { period_date: LocalDate; target: number; actual: number | null; met: boolean; state: Report }[]
  }
  collective_milestone_detail?: {
    total: number
    target: number
    ratio: number
    unit: string | null
    achieved_at: Instant | null
    closes_at: Instant | null
    daily: { local_date: LocalDate; amount: number }[]
  }
}

// A goal as its editor sees it. Fields that do not apply are absent.
export type GoalDefinitionView = {
  id: string
  revision: number
  draft: boolean
  pending_targets: {
    timeline: 'individual' | 'collective'
    target: number
    group_threshold: number | null
    effective_from: Instant
  }[]
  kind: GoalKind
  scope: GoalScope
  source_goal_id?: string
  name: string
  method: Method
  participation: Participation
  rhythm?: Rhythm
  collective_rhythm?: Rhythm
  personalized: boolean
  unit?: string
  direction?: Direction
  target?: number
  group_threshold?: number
  collective_target?: number
  response_mode: ResponseMode
  response_prompt?: string
  deadline_date?: LocalDate
  widgets: GoalWidgetKey[]
}

export type GoalCreator = { member_id: string; display_name: string | null; is_you: boolean }

export type GoalItem = {
  id: string
  kind: GoalKind
  scope: GoalScope
  name: string
  method: Method
  participation: Participation
  rhythm: Rhythm | null
  collective_rhythm: Rhythm | null
  personalized: boolean
  unit: string | null
  direction: Direction | null
  deadline_date: LocalDate | null
  activated_at: Instant
  archived_at: Instant | null
  revision: number
  featured: boolean
  response: { mode: ResponseMode; prompt: string | null }
  source: { id: string; name: string } | null
  creator: GoalCreator | null
  can_participate: boolean
  can_manage: boolean
  definition: GoalDefinitionView | null
  // Null for a linked campaign, and for an archived goal that ended before the
  // viewer joined.
  me: GoalMe | null
  collective: GoalCollective | null
  widgets: GoalWidgets
}

export type ArchivedGoal = {
  id: string
  kind: GoalKind
  scope: GoalScope
  name: string
  method: Method
  participation: Participation
  rhythm: Rhythm | null
  collective_rhythm: Rhythm | null
  unit: string | null
  direction: Direction | null
  deadline_date: LocalDate | null
  activated_at: Instant
  archived_at: Instant
  achieved_at: Instant | null
  source: { id: string; name: string } | null
  creator: GoalCreator | null
}

export type GoalHistory = {
  goal_id: string
  from: LocalDate
  to: LocalDate
  member: { display_name: string | null; is_you: boolean }
  goal: GoalItem
  // Current members whose records can be requested; null for a personal goal.
  members: { member_id: string; display_name: string | null; is_you: boolean }[] | null
  records: ActivityRecord[]
  periods: {
    period_date: LocalDate
    opens_at: Instant
    closes_at: Instant | null
    partial: boolean
    target: number
    actual: number | null
    met: boolean
    state: Report
    outcome: Outcome | null
  }[]
  collective_periods: {
    period_date: LocalDate
    opens_at: Instant
    closes_at: Instant | null
    partial: boolean
    target: number
    total: number
    met: boolean
  }[]
  group_periods: (GoalStreakToday & { period_date: LocalDate })[]
}

export type RecordResult = {
  activity: ActivityRecord
  goal: GoalItem
  // Whether any check-in credit covers the record, not whether this record earned it.
  check_in_credited: boolean
  achieved_goal_ids: string[]
}

export type VoidResult = { activity_id: string; voided: true }
export type ArchiveResult = { goal_id: string; archived_at: Instant; revision: number }

// Groups ------------------------------------------------------------------

export type GroupPage = {
  server_now: Instant
  time_zone: string
  today: LocalDate
  group: {
    id: string
    name: string
    description: string
    icon_key: string
    banner_key: string
    banner_focus_y: number
    member_count: number
  }
  viewer: { role: Role; can_manage: boolean; can_create_personal_goal: boolean }
  check_in: CheckInState
  goals: GoalItem[]
  personal_goals: GoalItem[]
  pin: { post: PostView; local_date: LocalDate; expires_at: Instant } | null
  revisions: { config_revision: number }
}

export type GroupOverview = {
  group_id: string
  name: string
  icon_key: string
  role: Role
  time_zone: string
  member_count: number
  check_in: {
    period: { date: LocalDate; opens_at: Instant; closes_at: Instant } | null
    credited: boolean
    eligible: number
    credited_count: number
  }
}

export type GroupConfig = {
  group_id: string
  config_revision: number
  name: string
  description: string
  icon_key: string
  banner_key: string
  banner_focus_y: number
  time_zone: string
  personal_goals_allowed: boolean
  check_in: {
    question: string
    widgets: CheckInWidgetKey[]
    current: CheckInVersion
    pending: CheckInVersion | null
  }
  featured_goal_id: string | null
  goals: GoalDefinitionView[]
}

export type ValidationResult = { valid: boolean; errors: FieldError[] }

export type CreateGroupResult = {
  group_id: string
  name: string
  time_zone: string
  time_zone_fallback: boolean
  config_revision: number
}

// Inputs ------------------------------------------------------------------

// For an edit, omitted fields keep their stored values.
export type GoalDefinitionInput = {
  kind?: GoalKind
  scope?: GoalScope
  source_goal_id?: string
  name?: string
  method?: Method
  participation?: Participation
  rhythm?: Rhythm
  collective_rhythm?: Rhythm
  personalized?: boolean
  unit?: string
  direction?: Direction
  target?: number
  group_threshold?: number
  collective_target?: number
  response_mode?: ResponseMode
  response_prompt?: string
  // "" clears a stored deadline.
  deadline_date?: LocalDate | ''
  widgets?: GoalWidgetKey[]
}

export type CheckInSettingsInput = {
  schedule?: Schedule
  weekday_mask?: number | null
  mode?: CheckInMode
  question?: string
  group_threshold?: number
  widgets?: CheckInWidgetKey[]
}

export type GroupSettingsInput = {
  name?: string
  description?: string
  icon_key?: string
  banner_key?: string
  banner_focus_y?: number
  personal_goals_allowed?: boolean
  check_in?: CheckInSettingsInput
}

export type GroupConfigInput = GroupSettingsInput & {
  name: string
  time_zone?: string
  goals?: (GoalDefinitionInput & { id: string })[]
  featured_goal_id?: string | null
}
