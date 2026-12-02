import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { startOfToday, startOfWeek } from '../lib/relativeTime'

export type GroupActivity = {
  weekCount: number
  lastAt: string | null
  checkedInToday: boolean
}

type Row = { group_id: string; user_id: string; created_at: string }
type Result = { key: string; activity?: Record<string, GroupActivity>; failed?: boolean }

// This week's check-in activity for each group, from one query. Counts only:
// no names or posts. "This week" starts Monday in the browser's time zone.
export function useGroupActivity(groupIds: string[], userId: string) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const ids = [...groupIds].sort().join(',')
  const key = ids ? `${userId}|${ids}|${attempt}` : ''

  useEffect(() => {
    if (!key) return
    let ignore = false
    const controller = new AbortController()
    const groupList = ids.split(',')

    async function load() {
      try {
        const weekStart = startOfWeek()
        const { count, data, error } = await supabase
          .from('check_ins')
          .select('group_id, user_id, created_at', { count: 'exact' })
          .in('group_id', groupList)
          .gte('created_at', weekStart.toISOString())
          .order('created_at', { ascending: false })
          .abortSignal(controller.signal)
          .returns<Row[]>()
        if (ignore) return
        if (error) throw error
        // A capped response can omit an entire group from the returned rows.
        const activity = count === data.length ? summarize(groupList, data, userId) : undefined
        setResult({ key, activity })
      } catch {
        if (!ignore) setResult({ key, failed: true })
      }
    }

    void load()
    return () => {
      ignore = true
      controller.abort()
    }
  }, [key, ids, userId])

  const current = result?.key === key ? result : null
  return {
    activity: current?.activity ?? {},
    loading: key !== '' && current === null,
    failed: current?.failed ?? false,
    retry: () => setAttempt((n) => n + 1),
  }
}

function summarize(groupIds: string[], rows: Row[], userId: string): Record<string, GroupActivity> {
  const today = startOfToday().getTime()
  const summary: Record<string, GroupActivity> = {}
  for (const id of groupIds) summary[id] = { weekCount: 0, lastAt: null, checkedInToday: false }
  for (const row of rows) {
    const group = summary[row.group_id]
    if (!group) continue
    group.weekCount += 1
    group.lastAt ??= row.created_at
    if (row.user_id === userId && new Date(row.created_at).getTime() >= today) group.checkedInToday = true
  }
  return summary
}
