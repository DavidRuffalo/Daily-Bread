// Work in progress that survives a reload, so a draft and the id it will be
// saved under are not lost to a dropped connection.
import { useCallback, useState } from 'react'
import { sessionStore } from './sessionStore.ts'

function read<T>(key: string): T | null {
  try {
    const raw = sessionStore()?.getItem(key)
    return raw ? JSON.parse(raw) as T : null
  } catch {
    return null
  }
}

export function useStoredState<T>(key: string, create: () => T) {
  const [value, setValue] = useState<T>(() => read<T>(key) ?? create())

  const update = useCallback((change: (current: T) => T) => {
    setValue((current) => {
      const next = change(current)
      try {
        sessionStore()?.setItem(key, JSON.stringify(next))
      } catch { /* Kept in memory only. */ }
      return next
    })
  }, [key])

  const clear = useCallback(() => {
    try {
      sessionStore()?.removeItem(key)
    } catch { /* Nothing was stored. */ }
  }, [key])

  const reset = useCallback(() => {
    clear()
    setValue(create())
  }, [clear, create])

  return [value, update, clear, reset] as const
}
