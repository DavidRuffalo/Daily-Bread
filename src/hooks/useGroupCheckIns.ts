import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { feedLimit, withCheckIn, type CheckIn } from '../lib/checkIns'

// A group's current check-in question and latest check-ins, shared by the
// check-in form, the feed, and the owner's question editor.
export function useGroupCheckIns(groupId: string) {
  const [prompt, setPrompt] = useState('')
  const [checkIns, setCheckIns] = useState<CheckIn[]>([])
  const [loading, setLoading] = useState(true)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let ignore = false
    const controller = new AbortController()

    async function loadCheckIns() {
      function loadHistory(includeWeekly: boolean) {
        const fields = 'id, group_id, user_id, author_name, status, note, prompt, created_at'
        return supabase.from(includeWeekly ? 'group_check_in_history' : 'check_ins')
          .select(includeWeekly ? fields + ', weekly_period' : fields)
          .eq('group_id', groupId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(feedLimit)
          .abortSignal(controller.signal)
          .returns<CheckIn[]>()
      }

      try {
        const [weeklyHistory, settings] = await Promise.all([
          loadHistory(true),
          supabase.from('groups').select('check_in_prompt').eq('id', groupId)
            .abortSignal(controller.signal).single<{ check_in_prompt: string }>(),
        ])
        if (ignore) return
        const history = ['PGRST205', '42P01'].includes(weeklyHistory.error?.code ?? '')
          ? await loadHistory(false)
          : weeklyHistory
        if (ignore) return
        if (history.error) throw history.error
        if (settings.error) throw settings.error
        setCheckIns(history.data)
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
    }
  }, [groupId, loadAttempt])

  const reload = useCallback(() => {
    setLoading(true)
    setLoadError('')
    setLoadAttempt((attempt) => attempt + 1)
  }, [])

  const addCheckIn = useCallback((checkIn: CheckIn) => {
    setCheckIns((current) => withCheckIn(current, checkIn))
  }, [])

  return { prompt, setPrompt, checkIns, addCheckIn, loading, loadError, reload }
}
