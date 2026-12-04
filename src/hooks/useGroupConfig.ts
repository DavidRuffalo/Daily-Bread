// The owner's view of a group's settings.
import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { GroupConfig } from '../lib/api/types.ts'

type State = { status: 'loading' | 'ready' | 'missing' | 'error'; config: GroupConfig | null }

export function useGroupConfig(groupId: string) {
  const [state, setState] = useState<State>({ status: 'loading', config: null })

  const refresh = useCallback(async () => {
    const result = await api.getGroupConfig({ group_id: groupId })
    if (result.ok) setState({ status: 'ready', config: result.data })
    else if (result.error.kind === 'forbidden') setState({ status: 'missing', config: null })
    else setState((current) => ({ status: current.config ? 'ready' : 'error', config: current.config }))
  }, [groupId])

  // Applies the settings a save returned.
  const replace = useCallback((config: GroupConfig) => setState({ status: 'ready', config }), [])

  useEffect(() => {
    async function start() {
      await refresh()
    }
    void start()
  }, [refresh])

  return { ...state, refresh, replace }
}
