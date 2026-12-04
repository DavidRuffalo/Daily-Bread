// Group page, configuration, and check-in. Argument names are the SQL names.
import type { Call } from './client.ts'
import type {
  CheckInHistory, CheckInResult, CreateGroupResult, GroupConfig, GroupConfigInput, GroupOverview,
  GroupPage, GroupSettingsInput, LocalDate, ValidationResult,
} from './types.ts'

import type { Entry, HistoryFilter } from '../checkInEntries.ts'

export type GroupMember = {
  display_name: string | null; role: 'owner' | 'member'; is_you: boolean
  member_id?: string | null; joined_at?: string | null
}

export function groupsApi(call: Call) {
  return {
    listGroupMembersForOwner: (args: { target_group_id: string; page_offset: number; page_limit: number }, signal?: AbortSignal) =>
      call<GroupMember[]>('list_group_members_for_owner', args, signal),
    removeGroupMember: (args: { target_group_id: string; target_member_id: string; expected_joined_at: string }) =>
      call<boolean>('remove_group_member', args),
    getGroupCheckInEntries: (args: {
      target_group_id: string; entry_filter: HistoryFilter; page_size: number; before_time: string | null; before_key: string | null
    }, signal?: AbortSignal) => call<Entry[]>('get_group_check_in_entries', args, signal),
    getMyGroupsOverview: () => call<GroupOverview[]>('get_my_groups_overview'),
    getGroupPage: (args: { group_id: string }) => call<GroupPage>('get_group_page', args),
    getGroupConfig: (args: { group_id: string }) => call<GroupConfig>('get_group_config', args),
    validateGroupConfig: (args: { config: GroupConfigInput }) =>
      call<ValidationResult>('validate_group_config', args),
    createGroupWithConfig: (args: { group_id: string; config: GroupConfigInput }) =>
      call<CreateGroupResult>('create_group_with_config', args),
    updateGroupSettings: (args: { group_id: string; expected_revision: number; patch: GroupSettingsInput }) =>
      call<GroupConfig>('update_group_settings', args),
    checkIn: (args: {
      group_id: string; request_id: string; expected_period_date: LocalDate
      answer?: string; expected_question?: string
    }) => call<CheckInResult>('check_in', args),
    getCheckInHistory: (args: { group_id: string; from_date?: LocalDate; to_date?: LocalDate }) =>
      call<CheckInHistory>('get_check_in_history', args),
  }
}
