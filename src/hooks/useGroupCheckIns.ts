import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { mergeCheckIns, type CheckIn, type HistoryFilter } from '../lib/checkIns'

const pageSize = 20
type HistoryCursor = Pick<CheckIn, 'created_at' | 'id'>

async function loadHistoryPage(groupId: string, userId: string, filter: HistoryFilter,
  cursor: HistoryCursor | null, signal: AbortSignal) {
  function loadHistory(includeWeekly: boolean) {
    const fields = 'id, group_id, user_id, author_name, status, note, prompt, created_at'
    const query = supabase.from(includeWeekly ? 'group_check_in_history' : 'check_ins')
      .select(includeWeekly ? fields + ', weekly_period' : fields)
      .eq('group_id', groupId)
    if (filter === 'mine') query.eq('user_id', userId)
    if (filter === 'needs_support') query.eq('status', 'needs_support')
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
export function useGroupCheckIns(groupId: string, userId: string) {
  const [prompt, setPrompt] = useState('')
  const [promptLoading, setPromptLoading] = useState(true)
  const [promptFailed, setPromptFailed] = useState(false)
  const [promptAttempt, setPromptAttempt] = useState(0)
  const [filter, setFilter] = useState<HistoryFilter>('all')
  const [checkIns, setCheckIns] = useState<CheckIn[]>([])
  const [loading, setLoading] = useState(true)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [nextCursor, setNextCursor] = useState<HistoryCursor | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderLoadError, setOlderLoadError] = useState('')
  const firstPageRequest = useRef<AbortController | null>(null)
  const olderRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadPrompt() {
      try {
        const { data, error } = await supabase.from('groups').select('check_in_prompt').eq('id', groupId)
          .abortSignal(controller.signal).single<{ check_in_prompt: string }>()
        if (controller.signal.aborted) return
        if (error) throw error
        setPrompt(data.check_in_prompt)
      } catch {
        if (!controller.signal.aborted) setPromptFailed(true)
      } finally {
        if (!controller.signal.aborted) setPromptLoading(false)
      }
    }

    void loadPrompt()
    return () => controller.abort()
  }, [groupId, promptAttempt])

  function reloadPrompt() {
    setPromptLoading(true)
    setPromptFailed(false)
    setPromptAttempt((attempt) => attempt + 1)
  }

  useEffect(() => {
    const controller = new AbortController()
    firstPageRequest.current = controller

    async function loadCheckIns() {
      try {
        const history = await loadHistoryPage(groupId, userId, filter, null, controller.signal)
        if (controller.signal.aborted) return
        // Keep any successful post that arrived while the first page was loading.
        setCheckIns((current) => mergeCheckIns(current, history.rows))
        setNextCursor(history.nextCursor)
      } catch {
        if (!controller.signal.aborted) setLoadError('Unable to load check-ins. Check your connection and try again.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void loadCheckIns()
    return () => {
      controller.abort()
      olderRequest.current?.abort()
    }
  }, [groupId, userId, filter, loadAttempt])

  function resetHistory() {
    firstPageRequest.current?.abort()
    olderRequest.current?.abort()
    olderRequest.current = null
    setLoading(true)
    setLoadingOlder(false)
    setLoadError('')
    setOlderLoadError('')
    setNextCursor(null)
    setCheckIns([])
    setLoadAttempt((attempt) => attempt + 1)
  }

  function changeFilter(next: HistoryFilter) {
    if (next === filter) return
    setFilter(next)
    resetHistory()
  }

  function reload() {
    resetHistory()
    reloadPrompt()
  }

  async function loadOlder() {
    if (!nextCursor || loading || olderRequest.current) return
    const controller = new AbortController()
    olderRequest.current = controller
    setLoadingOlder(true)
    setOlderLoadError('')
    try {
      const history = await loadHistoryPage(groupId, userId, filter, nextCursor, controller.signal)
      if (controller.signal.aborted) return
      setCheckIns((current) => mergeCheckIns(current, history.rows))
      setNextCursor(history.nextCursor)
      return history.rows[0]?.id
    } catch {
      if (!controller.signal.aborted) setOlderLoadError('Unable to load older check-ins. Try again.')
    } finally {
      if (olderRequest.current === controller) {
        olderRequest.current = null
        if (!controller.signal.aborted) setLoadingOlder(false)
      }
    }
  }

  const addCheckIn = useCallback((checkIn: CheckIn) => {
    setCheckIns((current) => mergeCheckIns(current, [checkIn]))
  }, [])

  // A post can finish while the member switches filters.
  const visibleCheckIns = checkIns.filter((checkIn) => filter === 'all'
    || (filter === 'mine' ? checkIn.user_id === userId : checkIn.status === 'needs_support'))

  return {
    prompt, setPrompt, promptLoading, promptFailed, reloadPrompt,
    checkIns: visibleCheckIns, addCheckIn, filter, changeFilter, loading, loadError, reload,
    hasOlder: nextCursor !== null, loadingOlder, olderLoadError, loadOlder,
  }
}
