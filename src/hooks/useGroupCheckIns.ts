import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { mergeCheckIns, type CheckIn } from '../lib/checkIns'

const pageSize = 20
type HistoryCursor = Pick<CheckIn, 'created_at' | 'id'>

async function loadHistoryPage(groupId: string, cursor: HistoryCursor | null, signal: AbortSignal) {
  function loadHistory(includeWeekly: boolean) {
    const fields = 'id, group_id, user_id, author_name, status, note, prompt, created_at'
    const query = supabase.from(includeWeekly ? 'group_check_in_history' : 'check_ins')
      .select(includeWeekly ? fields + ', weekly_period' : fields)
      .eq('group_id', groupId)
    if (cursor) {
      // Use the timestamp from PostgREST verbatim, including its microseconds.
      const timestamp = JSON.stringify(cursor.created_at)
      const id = JSON.stringify(cursor.id)
      query.or(`created_at.lt.${timestamp},and(created_at.eq.${timestamp},id.lt.${id})`)
    }
    return query
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(pageSize + 1)
      .abortSignal(signal)
      .returns<CheckIn[]>()
  }

  const weeklyHistory = await loadHistory(true)
  const history = ['PGRST205', '42P01'].includes(weeklyHistory.error?.code ?? '')
    ? await loadHistory(false)
    : weeklyHistory
  if (history.error) throw history.error
  const rows = history.data.slice(0, pageSize)
  const nextCursor = history.data.length > pageSize ? rows[pageSize - 1] : null
  return { rows, nextCursor }
}

// A group's question and check-in history, shared by the form, feed, and editor.
export function useGroupCheckIns(groupId: string) {
  const [prompt, setPrompt] = useState('')
  const [checkIns, setCheckIns] = useState<CheckIn[]>([])
  const [loading, setLoading] = useState(true)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [nextCursor, setNextCursor] = useState<HistoryCursor | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderLoadError, setOlderLoadError] = useState('')
  const olderRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    let ignore = false
    const controller = new AbortController()

    async function loadCheckIns() {
      try {
        const [history, settings] = await Promise.all([
          loadHistoryPage(groupId, null, controller.signal),
          supabase.from('groups').select('check_in_prompt').eq('id', groupId)
            .abortSignal(controller.signal).single<{ check_in_prompt: string }>(),
        ])
        if (ignore) return
        if (settings.error) throw settings.error
        // Keep any successful post that arrived while the first page was loading.
        setCheckIns((current) => mergeCheckIns(current, history.rows))
        setNextCursor(history.nextCursor)
        setPrompt(settings.data.check_in_prompt)
      } catch {
        if (!ignore) setLoadError('Unable to load check-ins. Check your connection and try again.')
      } finally {
        if (!ignore) setLoading(false)
      }
    }

    void loadCheckIns()
    return () => {
      ignore = true
      controller.abort()
      olderRequest.current?.abort()
    }
  }, [groupId, loadAttempt])

  const reload = useCallback(() => {
    if (olderRequest.current) return
    setLoading(true)
    setLoadError('')
    setOlderLoadError('')
    setNextCursor(null)
    setCheckIns([])
    setLoadAttempt((attempt) => attempt + 1)
  }, [])

  async function loadOlder() {
    if (!nextCursor || loading || olderRequest.current) return
    const controller = new AbortController()
    olderRequest.current = controller
    setLoadingOlder(true)
    setOlderLoadError('')
    try {
      const history = await loadHistoryPage(groupId, nextCursor, controller.signal)
      if (controller.signal.aborted) return
      setCheckIns((current) => mergeCheckIns(current, history.rows))
      setNextCursor(history.nextCursor)
      return history.rows[0]?.id
    } catch {
      if (!controller.signal.aborted) setOlderLoadError('Unable to load older check-ins. Try again.')
    } finally {
      olderRequest.current = null
      if (!controller.signal.aborted) setLoadingOlder(false)
    }
  }

  const addCheckIn = useCallback((checkIn: CheckIn) => {
    setCheckIns((current) => mergeCheckIns(current, [checkIn]))
  }, [])

  return {
    prompt, setPrompt, checkIns, addCheckIn, loading, loadError, reload,
    hasOlder: nextCursor !== null, loadingOlder, olderLoadError, loadOlder,
  }
}
