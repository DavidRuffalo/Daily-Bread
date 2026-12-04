import { api } from './api'

export type HistoryFilter = 'all' | 'mine' | 'needs_support'
export type Entry = {
  entry_key: string
  posted_at: string
  author_name: string | null
  status: 'on_track' | 'needs_support' | 'answered' | 'checked_in'
  question: string | null
  answer: string | null
  opens_at: string | null
  closes_at: string | null
  time_zone: string | null
}

export const statusLabels = {
  on_track: 'On track', needs_support: 'Need support', answered: 'Answered', checked_in: 'Checked in',
}
export type Cursor = Pick<Entry, 'entry_key' | 'posted_at'>

export async function loadEntries(groupId: string, filter: HistoryFilter, cursor: Cursor | null, signal: AbortSignal, size = 20) {
  const result = await api.getGroupCheckInEntries({
    target_group_id: groupId, entry_filter: filter, page_size: size + 1,
    before_time: cursor?.posted_at ?? null, before_key: cursor?.entry_key ?? null,
  }, signal)
  if (!result.ok) throw result.error
  const { data } = result
  const entries = data.slice(0, size)
  return { entries, cursor: data.length > size ? entries[size - 1] : null }
}
