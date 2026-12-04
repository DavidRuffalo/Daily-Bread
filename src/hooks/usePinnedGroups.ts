import { useCallback, useEffect, useState } from 'react'

function readPins(prefix: string): Set<string> {
  const pins = new Set<string>()
  try {
    const storage = window.localStorage
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key?.startsWith(prefix)) pins.add(key.slice(prefix.length))
    }
  } catch {
    // Browser storage can be disabled.
  }
  return pins
}

export function usePinnedGroups(userId: string) {
  const prefix = `daily-bread.pinned-group.${userId}.`
  const [pinnedGroupIds, setPinnedGroupIds] = useState(() => readPins(prefix))

  useEffect(() => {
    function syncPins(event: StorageEvent) {
      if ((event.key === null || event.key.startsWith(prefix)) && event.storageArea === window.localStorage) {
        setPinnedGroupIds(readPins(prefix))
      }
    }
    window.addEventListener('storage', syncPins)
    return () => window.removeEventListener('storage', syncPins)
  }, [prefix])

  const toggleGroupPin = useCallback((groupId: string) => {
    const next = new Set(pinnedGroupIds)
    const unpinned = next.delete(groupId)
    if (!unpinned) next.add(groupId)
    setPinnedGroupIds(next)

    try {
      const key = prefix + groupId
      if (unpinned) window.localStorage.removeItem(key)
      else window.localStorage.setItem(key, '1')
    } catch {
      // Keep the selection available during this sign-in.
    }
  }, [pinnedGroupIds, prefix])

  return { pinnedGroupIds, toggleGroupPin }
}
