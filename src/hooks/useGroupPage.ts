// The group page read. Reloads keep the current content on screen, and only the
// newest request is applied.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { GroupPage } from '../lib/api/types.ts'

type State = {
  status: 'loading' | 'ready' | 'missing' | 'error'
  page: GroupPage | null
  // performance.now() when the page arrived.
  fetchedAt: number
  // Reloads in a row that failed.
  failures: number
}

const initial: State = { status: 'loading', page: null, fetchedAt: 0, failures: 0 }

export function useGroupPage(groupId: string) {
  const [state, setState] = useState(initial)
  const latest = useRef(initial)
  const sequence = useRef(0)

  const commit = useCallback((next: State) => {
    latest.current = next
    setState(next)
  }, [])

  const refresh = useCallback(async (): Promise<GroupPage | null> => {
    const turn = ++sequence.current
    const result = await api.getGroupPage({ group_id: groupId })
    if (turn !== sequence.current) return result.ok ? result.data : null
    const current = latest.current
    if (result.ok) {
      commit({ status: 'ready', page: result.data, fetchedAt: performance.now(), failures: 0 })
      return result.data
    }
    if (result.error.kind === 'forbidden') commit({ ...initial, status: 'missing' })
    else commit({ ...current, status: current.page ? 'ready' : 'error', failures: current.failures + 1 })
    return null
  }, [groupId, commit])

  const retry = useCallback(() => {
    commit(initial)
    void refresh()
  }, [commit, refresh])

  // Applies a confirmed write before the reload answers.
  const patch = useCallback((change: (page: GroupPage) => GroupPage) => {
    const current = latest.current
    if (!current.page) return
    sequence.current += 1
    commit({ ...current, page: change(current.page) })
  }, [commit])

  const current = useCallback(() => latest.current.page, [])

  useEffect(() => {
    async function start() {
      await refresh()
    }
    void start()
  }, [refresh])

  return { ...state, refresh, retry, patch, current }
}
