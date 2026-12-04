// The shape of the files in browser-tests/fixtures, written by
// supabase/tests/export-fixtures.mjs.
import type {
  ArchivedGoal, ArchiveResult, CheckInHistory, CheckInResult, CommunityFeed, CreateGroupResult,
  GoalHistory, GoalItem, GroupConfig, GroupOverview, GroupPage, PinResult, PostView, ReactionResult,
  RecordResult, ValidationResult, VoidResult,
} from '../../src/lib/api/types.ts'

export type ScenarioFixture = {
  scenario: number
  title: string
  pages: Record<string, GroupPage>
  feeds?: Record<string, CommunityFeed>
  histories?: Record<string, GoalHistory>
  checkInHistories?: Record<string, CheckInHistory>
  configs?: Record<string, GroupConfig>
  records?: Record<string, RecordResult>
  created?: CreateGroupResult
}

// contracts.json: results of every redesign RPC, keyed by its name.
export type ContractFixture = {
  validate_group_config: ValidationResult[]
  create_group_with_config: CreateGroupResult[]
  update_group_settings: GroupConfig[]
  get_group_config: GroupConfig[]
  get_group_page: GroupPage[]
  get_my_groups_overview: GroupOverview[][]
  check_in: CheckInResult[]
  get_check_in_history: CheckInHistory[]
  get_community_feed: CommunityFeed[]
  create_post: PostView[]
  set_reaction: ReactionResult[]
  pin_post: PinResult[]
  unpin_post: boolean[]
  save_goal: GoalItem[]
  archive_goal: ArchiveResult[]
  arrange_goals: GroupConfig[]
  set_my_goal_target: GoalItem[]
  record_goal_activity: RecordResult[]
  void_goal_activity: VoidResult[]
  get_goal_history: GoalHistory[]
  list_archived_goals: ArchivedGoal[][]
}

// errors.json: refusals as PostgREST reports them.
export type ErrorFixture = Record<string, {
  status: number
  error: { code: string; details: string | null; hint: string | null; message: string }
}>
