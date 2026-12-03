import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { GroupsContext, type Group } from '../context/GroupsContext'
import { usePinnedGroups } from '../hooks/usePinnedGroups'
import { supabase } from '../lib/supabase'

// Loads the signed-in user's groups once and shares them (see GroupsContext).
// Key it by user id so switching accounts starts fresh.
export default function GroupsProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(true)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [loadError, setLoadError] = useState('')
  const { pinnedGroupIds, toggleGroupPin } = usePinnedGroups(userId)

  useEffect(() => {
    let ignore = false
    const controller = new AbortController()

    async function loadGroups() {
      try {
        const { data, error } = await supabase
          .from('groups')
          .select('id, name, created_by, created_at')
          .order('created_at', { ascending: false })
          .order('id')
          .abortSignal(controller.signal)
          .returns<Group[]>()

        if (ignore) return
        if (error) throw error
        setGroups(data)
      } catch {
        if (!ignore) setLoadError('Unable to load your groups. Check your connection and try again.')
      } finally {
        if (!ignore) setLoading(false)
      }
    }

    void loadGroups()
    return () => {
      ignore = true
      controller.abort()
    }
  }, [userId, loadAttempt])

  const reload = useCallback(() => {
    setLoading(true)
    setLoadError('')
    setLoadAttempt((attempt) => attempt + 1)
  }, [])

  const addGroup = useCallback((group: Group) => {
    setGroups((current) => [group, ...current.filter((existing) => existing.id !== group.id)])
  }, [])

  const updateGroupName = useCallback((id: string, name: string) => {
    setGroups((current) => current.map((group) => group.id === id ? { ...group, name } : group))
    reload()
  }, [reload])

  const value = useMemo(() => {
    const orderedGroups = [...groups].sort((left, right) =>
      Number(pinnedGroupIds.has(right.id)) - Number(pinnedGroupIds.has(left.id)))
    return { groups: orderedGroups, loading, loadError, pinnedGroupIds, toggleGroupPin, reload, addGroup, updateGroupName }
  }, [groups, loading, loadError, pinnedGroupIds, toggleGroupPin, reload, addGroup, updateGroupName])
  return <GroupsContext.Provider value={value}>{children}</GroupsContext.Provider>
}
