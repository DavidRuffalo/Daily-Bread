// How the group page's interactions reach the outside world. The page supplies
// these; components never call the database, so a preview can supply its own.
import { createContext, useContext } from 'react'
import type { AppError } from '../../lib/api/errors.ts'
import type { FeedItem, LocalDate, PostView } from '../../lib/api/types.ts'
import type { PostCredit } from '../../lib/page/feed.ts'

export type Outcome<T> = { ok: true; data: T } | { ok: false; error: AppError }

export type PageActions = {
  mode: 'live' | 'preview'
  // Where unsent text is kept, and the prefix that separates people and groups.
  storage: Storage | null
  userId: string
  groupId: string
  checkIn: (input: { requestId: string; periodDate: LocalDate; answer?: string; question?: string }) =>
    Promise<Outcome<{ answer: PostView | null }>>
  post: (input: { requestId: string; body: string; parentId: string | null }) =>
    Promise<Outcome<{ post: PostView; credit: PostCredit }>>
  // Asks the server whether a post with this id exists: its text if so, null if
  // not, and undefined if the server could not be asked.
  findSent: (requestId: string, parentId: string | null) => Promise<string | null | undefined>
  react: (postId: string, active: boolean) => Promise<AppError | null>
  pin: (postId: string) => Promise<AppError | null>
  unpin: () => Promise<AppError | null>
  refreshFeed: () => void
  loadOlder: () => void
  // Hears text offered to the composer, such as a goal response to share.
  onShared: (listener: (text: string) => void) => () => void
}

export type CommunityState = {
  status: 'loading' | 'ready' | 'error'
  items: FeedItem[]
  hasOlder: boolean
  loadingOlder: boolean
  refreshing: boolean
  error: string | null
  // A just-published item to point out.
  highlight: string | null
}

export const ActionsContext = createContext<PageActions | null>(null)

export function useActions(): PageActions {
  const actions = useContext(ActionsContext)
  if (!actions) throw new Error('useActions must be used inside ActionsContext')
  return actions
}

// Community regions and the items they link to.
export const communityId = 'community'
export const checkInId = 'check-in'
export const pinnedId = 'pinned-discussion'
export const composerId = 'community-composer'
export const postElementId = (id: string) => `post-${id}`

// Moves keyboard focus and the viewport to another part of the page.
export function goTo(id: string): void {
  const target = document.getElementById(id)
  if (!target) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  target.focus({ preventScroll: true })
}
