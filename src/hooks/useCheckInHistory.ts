// The group's identity and its past check-in periods, loaded 90 days at a time.
import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { CheckInHistory, GroupPage } from '../lib/api/types.ts'
import { addDays } from '../lib/page/format.ts'
import { joinHistory } from '../lib/page/history.ts'

type State =
  | { status: 'loading' | 'missing' | 'error' }
  | { status: 'ready'; page: GroupPage; history: CheckInHistory; loadingEarlier: boolean; error: string | null }

export function useCheckInHistory(groupId: string) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let ignore = false
    async function load() {
      const [page, history] = await Promise.all([
        api.getGroupPage({ group_id: groupId }), api.getCheckInHistory({ group_id: groupId }),
      ])
      if (ignore) return
      if (page.ok && history.ok) {
        setState({ status: 'ready', page: page.data, history: history.data, loadingEarlier: false, error: null })
        return
      }
      const missing = [page, history].some((result) => !result.ok && result.error.kind === 'forbidden')
      setState({ status: missing ? 'missing' : 'error' })
    }
    void load()
    return () => { ignore = true }
  }, [groupId, attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  async function loadEarlier() {
    if (state.status !== 'ready' || state.loadingEarlier) return
    setState({ ...state, loadingEarlier: true, error: null })
    const to = addDays(state.history.from, -1)
    const result = await api.getCheckInHistory({ group_id: groupId, from_date: addDays(to, -89), to_date: to })
    setState(result.ok
      ? { ...state, history: joinHistory(state.history, result.data), loadingEarlier: false, error: null }
      : { ...state, loadingEarlier: false, error: `Earlier history could not be loaded. ${result.error.message}` })
  }

  return { state, retry, loadEarlier }
}
