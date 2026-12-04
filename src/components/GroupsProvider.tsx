import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { GroupsContext, type Group } from '../context/GroupsContext'
import { usePinnedGroups } from '../hooks/usePinnedGroups'
import { api } from '../lib/api'

// Loads the signed-in user's groups once and shares them (see GroupsContext).
// Key it by user id so switching accounts starts fresh.
export default function GroupsProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const { pinnedGroupIds, toggleGroupPin } = usePinnedGroups(userId)
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const sequence = useRef(0)

  // Only the newest read is applied.
  const load = useCallback(async () => {
    const turn = ++sequence.current
    const result = await api.getMyGroupsOverview()
    if (turn !== sequence.current) return
    if (result.ok) {
      // The overview lists the oldest membership first; show the newest first.
      setGroups(result.data.map((overview) => ({
        id: overview.group_id, name: overview.name, role: overview.role, iconKey: overview.icon_key, overview,
      })).reverse())
      setLoadError('')
    } else {
      setLoadError('Unable to load your groups. Check your connection and try again.')
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    async function start() {
      await load()
    }
    void start()
  }, [load, userId])

  const reload = useCallback(() => {
    setLoading(true)
    setLoadError('')
    void load()
  }, [load])

  const refresh = useCallback(() => void load(), [load])

  const updateGroupName = useCallback((id: string, name: string) => {
    setGroups((current) => current.map((group) => group.id === id ? { ...group, name } : group))
    refresh()
  }, [refresh])

  const value = useMemo(
    () => ({
      groups: [...groups].sort((a, b) => Number(pinnedGroupIds.has(b.id)) - Number(pinnedGroupIds.has(a.id))),
      pinnedGroupIds, toggleGroupPin, loading, loadError, reload, refresh, updateGroupName,
    }),
    [groups, pinnedGroupIds, toggleGroupPin, loading, loadError, reload, refresh, updateGroupName],
  )
  return <GroupsContext.Provider value={value}>{children}</GroupsContext.Provider>
}
