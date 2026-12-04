// Goals, progress, and goal history. Argument names are the SQL names.
import type { Call } from './client.ts'
import type {
  ActivityKind, ArchivedGoal, ArchiveResult, GoalDefinitionInput, GoalHistory, GoalItem,
  GroupConfig, LocalDate, RecordResult, VoidResult,
} from './types.ts'

export function goalsApi(call: Call) {
  return {
    // expected_revision is null when creating.
    saveGoal: (args: {
      goal_id: string; group_id: string; expected_revision: number | null; definition: GoalDefinitionInput
    }) => call<GoalItem>('save_goal', args),
    archiveGoal: (args: { goal_id: string; expected_revision: number }) =>
      call<ArchiveResult>('archive_goal', args),
    arrangeGoals: (args: {
      group_id: string; expected_revision: number; ordered_goal_ids: string[]; featured_goal_id?: string | null
    }) => call<GroupConfig>('arrange_goals', args),
    setMyGoalTarget: (args: { goal_id: string; target: number }) =>
      call<GoalItem>('set_my_goal_target', args),
    recordGoalActivity: (args: {
      goal_id: string; request_id: string; expected_local_date: LocalDate; kind: ActivityKind
      amount?: number; response?: string; expected_prompt?: string
    }) => call<RecordResult>('record_goal_activity', args),
    voidGoalActivity: (args: { activity_id: string }) => call<VoidResult>('void_goal_activity', args),
    getGoalHistory: (args: { goal_id: string; from_date?: LocalDate; to_date?: LocalDate; user_id?: string }) =>
      call<GoalHistory>('get_goal_history', args),
    listArchivedGoals: (args: { group_id: string }) => call<ArchivedGoal[]>('list_archived_goals', args),
  }
}
