import type { CheckIn, HistoryFilter } from './checkIns'
import { supabase } from './supabase'

export type HistoryCursor = Pick<CheckIn, 'created_at' | 'id'>

type HistoryRequest = {
  groupId: string
  userId: string
  filter: HistoryFilter
  cursor: HistoryCursor | null
  signal: AbortSignal
  pageSize?: number
}

export async function loadHistoryPage({ groupId, userId, filter, cursor, signal, pageSize = 20 }: HistoryRequest) {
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
