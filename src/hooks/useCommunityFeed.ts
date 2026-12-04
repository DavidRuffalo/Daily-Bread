// The community feed: merged by id, so reloading keeps older pages and never
// repeats a post.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { AppError } from '../lib/api/errors.ts'
import type { FeedCursor, PostView } from '../lib/api/types.ts'
import {
  addPost, appendPage, findPost, findThread, mergeFirstPage, setReaction, toggled,
} from '../lib/page/feed.ts'
import type { Encourage, Feed } from '../lib/page/feed.ts'

type State = { feed: Feed | null; refreshing: boolean; loadingOlder: boolean; error: string | null }

const initial: State = { feed: null, refreshing: false, loadingOlder: false, error: null }

export function useCommunityFeed(groupId: string, pinnedId?: string) {
  const [state, setState] = useState(initial)
  // Encouragement shown before the server has confirmed it.
  const [pending, setPending] = useState<Record<string, Encourage>>({})
  const latest = useRef(initial)
  const sequence = useRef(0)

  const change = useCallback((patch: Partial<State>) => {
    latest.current = { ...latest.current, ...patch }
    setState(latest.current)
  }, [])

  const edit = useCallback((apply: (feed: Feed) => Feed) => {
    if (latest.current.feed) change({ feed: apply(latest.current.feed) })
  }, [change])

  // True when the newest posts were loaded.
  const load = useCallback(async (): Promise<boolean> => {
    const turn = ++sequence.current
    const result = await api.getCommunityFeed({ group_id: groupId })
    if (turn !== sequence.current) return result.ok
    if (!result.ok) {
      change({ refreshing: false, error: `The community could not be loaded. ${result.error.message}` })
      return false
    }
    const feed = mergeFirstPage(latest.current.feed, result.data)
    change({ feed, error: null })

    // Replies do not move their parent to the first page. Re-read an older
    // pinned thread from its nearest known cursor, even if it is cached.
    if (pinnedId && result.data.next_cursor && !findThread(result.data.items, pinnedId)) {
      const index = feed.items.findIndex((item) => item.id === pinnedId)
      let cursor: FeedCursor | null = index > 0 ? feed.items[index - 1] : result.data.next_cursor
      while (cursor) {
        const older = await api.getCommunityFeed({
          group_id: groupId, before_created_at: cursor.created_at, before_id: cursor.id,
        })
        if (turn !== sequence.current) return older.ok
        if (!older.ok) {
          change({ refreshing: false, error: `The pinned discussion could not be refreshed. ${older.error.message}` })
          return false
        }
        const thread = findThread(older.data.items, pinnedId)
        const fromId: string = cursor.id
        edit((current) => {
          if (current.cursor?.id === fromId) return appendPage(current, older.data)
          if (!thread) return current
          return { ...current, items: current.items.map((item) => item.id === thread.id ? thread : item) }
        })
        if (thread || older.data.next_cursor?.id === fromId) break
        cursor = older.data.next_cursor
      }
    }
    change({ refreshing: false })
    return true
  }, [groupId, pinnedId, change, edit])

  const refresh = useCallback(() => {
    change({ refreshing: true })
    return load()
  }, [change, load])

  const loadOlder = useCallback(async (): Promise<boolean> => {
    const cursor = latest.current.feed?.cursor
    if (!cursor || latest.current.loadingOlder) return false
    change({ loadingOlder: true })
    const result = await api.getCommunityFeed({
      group_id: groupId, before_created_at: cursor.created_at, before_id: cursor.id,
    })
    if (result.ok && latest.current.feed) {
      const feed = latest.current.feed
      change({ feed: feed.cursor?.id === cursor.id ? appendPage(feed, result.data) : feed, loadingOlder: false, error: null })
    } else {
      change({ loadingOlder: false, error: result.ok ? null : `Older posts could not be loaded. ${result.error.message}` })
    }
    return result.ok
  }, [groupId, change])

  // Loads older pages until a thread appears, within reason.
  const reach = useCallback(async (threadId: string) => {
    for (let page = 0; page < 10; page += 1) {
      const feed = latest.current.feed
      if (!feed || findThread(feed.items, threadId) || !await loadOlder()) return
    }
  }, [loadOlder])

  const findSent = useCallback(async (id: string, parentId: string | null) => {
    if (!await load()) return undefined
    if (parentId) await reach(parentId)
    return findPost(latest.current.feed?.items ?? [], id)?.body ?? null
  }, [load, reach])

  const add = useCallback((post: PostView) => {
    edit((feed) => ({ ...feed, items: addPost(feed.items, post) }))
  }, [edit])

  const react = useCallback(async (post: PostView, active: boolean): Promise<AppError | null> => {
    setPending((now) => ({ ...now, [post.id]: toggled(post.reactions.encourage, active) }))
    const result = await api.setReaction({ post_id: post.id, kind: 'encourage', active })
    if (result.ok) {
      edit((feed) => ({
        ...feed, items: setReaction(feed.items, post.id, { count: result.data.count, mine: result.data.active }),
      }))
    }
    setPending((now) => Object.fromEntries(Object.entries(now).filter(([id]) => id !== post.id)))
    return result.ok ? null : result.error
  }, [edit])

  useEffect(() => {
    void load()
  }, [load])

  const items = useMemo(
    () => Object.entries(pending).reduce((list, [id, reaction]) => setReaction(list, id, reaction), state.feed?.items ?? []),
    [state.feed, pending],
  )
  const current = useCallback(() => latest.current.feed?.items ?? [], [])

  return {
    status: state.feed ? 'ready' as const : state.error ? 'error' as const : 'loading' as const,
    items,
    pending,
    hasOlder: !!state.feed?.cursor,
    loadingOlder: state.loadingOlder,
    refreshing: state.refreshing,
    error: state.error,
    current, refresh, loadOlder, findSent, add, react,
  }
}
