// Merging and grouping community items. Items are matched by id, so a refresh
// or a retried write never shows anything twice.
import type { CommunityFeed, FeedCursor, FeedItem, GroupPage, LocalDate, PostView } from '../api/types.ts'
import { localDateOf } from './format.ts'

export type Thread = Extract<FeedItem, { replies: PostView[] }>
export type Feed = { items: FeedItem[]; cursor: FeedCursor | null }

export function isThread(item: FeedItem): item is Thread {
  return item.type !== 'legacy_check_in'
}

// Newest first, ties broken by id, as the server orders them.
function newestFirst(first: FeedItem, second: FeedItem): number {
  return second.created_at.localeCompare(first.created_at) || second.id.localeCompare(first.id)
}

function union(current: FeedItem[], incoming: FeedItem[]): FeedItem[] {
  const byId = new Map(current.map((item) => [item.id, item]))
  for (const item of incoming) byId.set(item.id, item)
  return [...byId.values()].sort(newestFirst)
}

// A reloaded first page. Older pages already loaded stay, unless so much
// arrived that the new page no longer reaches them; showing both would leave a
// silent gap between them.
export function mergeFirstPage(current: Feed | null, page: CommunityFeed): Feed {
  const fresh = { items: page.items, cursor: page.next_cursor }
  if (!current?.items.length) return fresh
  const known = new Set(current.items.map((item) => item.id))
  if (page.next_cursor && !page.items.some((item) => known.has(item.id))) return fresh
  // A complete first page means nothing older remains.
  return { items: union(current.items, page.items), cursor: page.next_cursor ? current.cursor : null }
}

export function appendPage(current: Feed, page: CommunityFeed): Feed {
  return { items: union(current.items, page.items), cursor: page.next_cursor }
}

// Shows the viewer's own new post or reply before the feed reloads.
export function addPost(items: FeedItem[], post: PostView): FeedItem[] {
  if (post.parent_id === null) {
    if (items.some((item) => item.id === post.id)) return items
    return union(items, [{ ...post, replies: [] }])
  }
  return items.map((item) => !isThread(item) || item.id !== post.parent_id
    || item.replies.some((reply) => reply.id === post.id)
    ? item
    : { ...item, replies: [...item.replies, post] })
}

export type Encourage = { count: number; mine: boolean }

export function withReaction<T extends PostView>(post: T, reaction: Encourage | undefined): T {
  return reaction ? { ...post, reactions: { encourage: reaction } } : post
}

export function setReaction(items: FeedItem[], postId: string, reaction: Encourage): FeedItem[] {
  return items.map((item) => {
    if (!isThread(item)) return item
    if (item.id === postId) return withReaction(item, reaction)
    if (!item.replies.some((reply) => reply.id === postId)) return item
    return { ...item, replies: item.replies.map((reply) => reply.id === postId ? withReaction(reply, reaction) : reply) }
  })
}

export function toggled(current: Encourage, active: boolean): Encourage {
  if (current.mine === active) return current
  return { mine: active, count: Math.max(0, current.count + (active ? 1 : -1)) }
}

export function findThread(items: FeedItem[], id: string): Thread | undefined {
  return items.find((item): item is Thread => item.id === id && isThread(item))
}

export function findPost(items: FeedItem[], id: string): PostView | undefined {
  for (const item of items) {
    if (!isThread(item)) continue
    if (item.id === id) return item
    const reply = item.replies.find((candidate) => candidate.id === id)
    if (reply) return reply
  }
  return undefined
}

// Consecutive items that share a date in the group's zone.
export function groupByDay(items: FeedItem[], zone: string): { date: LocalDate; items: FeedItem[] }[] {
  const days: { date: LocalDate; items: FeedItem[] }[] = []
  for (const item of items) {
    const date = localDateOf(item.created_at, zone)
    const last = days[days.length - 1]
    if (last?.date === date) last.items.push(item)
    else days.push({ date, items: [item] })
  }
  return days
}

// What to tell someone after they post, given the page before and after.
export type PostCredit = 'counted' | 'needs_answer' | 'none'

export function postCredit(before: GroupPage['check_in'] | undefined, after: GroupPage['check_in']): PostCredit {
  const alreadyCounted = !!before?.me.credited && before.period?.date === after.period?.date
  if (after.me.credited && !alreadyCounted) return 'counted'
  return after.mode === 'guided' && after.me.answer_required ? 'needs_answer' : 'none'
}
