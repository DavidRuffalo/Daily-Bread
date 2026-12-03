import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

export type DailyHabit = 'read' | 'pray' | 'reflect'

type TodayRoutine = {
  day: string
  time_zone: string
  server_now: string
  next_day_at: string
  checked_in_today: boolean
  days: { day: string; habits: DailyHabit[] }[]
}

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
        const { data, error } = await supabase.rpc('get_today_routine', {
          time_zone_hint: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        }).abortSignal(request.signal)
        if (request.signal.aborted) return
        if (error) {
          const unavailable = ['PGRST202', '42883'].includes(error.code)
          setLoad({ state: unavailable ? 'unavailable' : 'error' })
          return
        }
        setLoad({ state: 'ready', routine: data as TodayRoutine })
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
      const { data, error } = await supabase.rpc('set_today_habit', {
        expected_day: routine.day, habit_key: habit, is_completed: completed,
      }).abortSignal(request.signal)
      if (request.signal.aborted) return
      if (error?.code === 'PT409') {
        setSaveError('A new day started. Review today’s checklist before marking it complete.')
        refresh()
      } else if (error) {
        throw error
      } else {
        setLoad({ state: 'ready', routine: data as TodayRoutine })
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
