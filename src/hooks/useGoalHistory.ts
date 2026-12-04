// One goal's history for one member. Reloads keep what is on screen, and only
// the newest request is applied.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { GoalHistory } from '../lib/api/types.ts'

type State = { status: 'loading' | 'ready' | 'missing' | 'error'; history: GoalHistory | null; failed: boolean }

const initial: State = { status: 'loading', history: null, failed: false }

export function useGoalHistory(goalId: string, memberId: string | null) {
  const [state, setState] = useState(initial)
  const sequence = useRef(0)

  const refresh = useCallback(async () => {
    const turn = ++sequence.current
    const result = await api.getGoalHistory({ goal_id: goalId, user_id: memberId ?? undefined })
    if (turn !== sequence.current) return
    if (result.ok) return setState({ status: 'ready', history: result.data, failed: false })
    if (result.error.kind === 'forbidden') return setState({ ...initial, status: 'missing' })
    setState((current) => ({ ...current, status: current.history ? 'ready' : 'error', failed: true }))
  }, [goalId, memberId])

  useEffect(() => {
    async function start() {
      await refresh()
    }
    void start()
  }, [refresh])

  return { ...state, refresh }
}
