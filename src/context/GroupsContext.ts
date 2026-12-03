import { createContext, useContext } from 'react'

export type Group = {
  id: string
  name: string
  created_by: string
  created_at: string
}

export type GroupsState = {
  groups: Group[]
  loading: boolean
  loadError: string
  pinnedGroupIds: ReadonlySet<string>
  toggleGroupPin: (groupId: string) => void
  reload: () => void
  addGroup: (group: Group) => void
  updateGroupName: (id: string, name: string) => void
}

// The signed-in user's groups, shared by the drawer, page titles, and My groups.
export const GroupsContext = createContext<GroupsState | null>(null)

export function useGroups(): GroupsState {
  const groups = useContext(GroupsContext)
  if (!groups) throw new Error('useGroups must be used inside GroupsProvider')
  return groups
}
