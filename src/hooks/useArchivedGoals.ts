import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { ArchivedGoal } from '../lib/api/types.ts'

export function useArchivedGoals(groupId: string) {
  const [state, setState] = useState<{ goals: ArchivedGoal[] | null; failed: boolean }>({ goals: null, failed: false })

  const load = useCallback(async () => {
    const result = await api.listArchivedGoals({ group_id: groupId })
    setState((current) => result.ok ? { goals: result.data, failed: false } : { ...current, failed: true })
  }, [groupId])

  useEffect(() => {
    async function start() {
      await load()
    }
    void start()
  }, [load])

  return { ...state, retry: load }
}
