import { createContext, useContext } from 'react'
import type { GroupOverview, Role } from '../lib/api/types.ts'

export type Group = {
  id: string
  name: string
  role: Role
  iconKey: string
  // Absent until the overview has been read.
  overview?: GroupOverview
}

export type GroupsState = {
  pinnedGroupIds: Set<string>
  toggleGroupPin: (groupId: string) => void
  groups: Group[]
  loading: boolean
  loadError: string
  // Loads again, showing the loading state.
  reload: () => void
  // Loads again behind what is already shown.
  refresh: () => void
  updateGroupName: (id: string, name: string) => void
}

// The signed-in user's groups, shared by the drawer, page titles, and My groups.
export const GroupsContext = createContext<GroupsState | null>(null)

export function useGroups(): GroupsState {
  const groups = useContext(GroupsContext)
  if (!groups) throw new Error('useGroups must be used inside GroupsProvider')
  return groups
}
