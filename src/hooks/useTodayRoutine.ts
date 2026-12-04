import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { DailyHabit, TodayRoutine } from '../lib/api/today.ts'

type LoadResult =
  | { state: 'loading' | 'error' | 'unavailable' }
  | { state: 'ready'; routine: TodayRoutine }

export function useTodayRoutine() {
  const [load, setLoad] = useState<LoadResult>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const writeRequest = useRef<AbortController | null>(null)
  const routine = load.state === 'ready' ? load.routine : null

  const refresh = useCallback(() => {
    setLoad({ state: 'loading' })
    setAttempt((current) => current + 1)
  }, [])

  useEffect(() => {
    const request = new AbortController()
    async function readRoutine() {
      try {
        const result = await api.getTodayRoutine({
          time_zone_hint: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        }, request.signal)
        if (request.signal.aborted) return
        if (!result.ok) {
          const unavailable = result.error.key === 'rpc_unavailable'
          setLoad({ state: unavailable ? 'unavailable' : 'error' })
          return
        }
        setLoad({ state: 'ready', routine: result.data })
      } catch {
        if (!request.signal.aborted) setLoad({ state: 'error' })
      }
    }

    void readRoutine()
    return () => request.abort()
  }, [attempt])

  useEffect(() => () => writeRequest.current?.abort(), [])

  useEffect(() => {
    if (!routine || saving) return
    const delay = Date.parse(routine.next_day_at) - Date.parse(routine.server_now)
    const timer = window.setTimeout(() => {
      if (!writeRequest.current) refresh()
    }, Math.max(500, delay + 100))
    function onVisibilityChange() {
      if (document.visibilityState === 'visible' && !writeRequest.current) refresh()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [routine, saving, refresh])

  async function setHabit(habit: DailyHabit, completed: boolean) {
    if (!routine || writeRequest.current) return
    const request = new AbortController()
    writeRequest.current = request
    setSaving(true)
    setSaveError('')
    try {
      const result = await api.setTodayHabit({
        expected_day: routine.day, habit_key: habit, is_completed: completed,
      }, request.signal)
      if (request.signal.aborted) return
      if (!result.ok && result.error.kind === 'conflict') {
        setSaveError('A new day started. Review today’s checklist before marking it complete.')
        refresh()
      } else if (!result.ok) {
        throw result.error
      } else {
        setLoad({ state: 'ready', routine: result.data })
      }
    } catch {
      if (!request.signal.aborted) setSaveError('Unable to confirm the change. Try again.')
    } finally {
      writeRequest.current = null
      if (!request.signal.aborted) setSaving(false)
    }
  }

  return { load, routine, saving, saveError, refresh, setHabit }
}
