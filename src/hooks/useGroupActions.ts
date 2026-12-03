// Connects the page's interactions to the database. After a write the page
// reloads, because one action can change check-in state, widgets, and the feed.
import { useMemo } from 'react'
import type { PageActions } from '../components/group/actions.ts'
import { api } from '../lib/api'
import type { AppError } from '../lib/api/errors.ts'
import { applyCheckIn } from '../lib/page/checkIn.ts'
import { findPost, postCredit } from '../lib/page/feed.ts'
import type { useCommunityFeed } from './useCommunityFeed.ts'
import type { useGroupPage } from './useGroupPage.ts'

type Sources = {
  userId: string
  groupId: string
  group: ReturnType<typeof useGroupPage>
  feed: ReturnType<typeof useCommunityFeed>
  onAnswer: (postId: string) => void
}

export function useGroupActions({ userId, groupId, group, feed, onAnswer }: Sources): PageActions {
  const { refresh: reload, patch, current: currentPage } = group
  const { refresh: reloadFeed, loadOlder, findSent, add, react, current: currentItems } = feed

  return useMemo(() => {
    // A lost membership shows the not-a-member page on the next read.
    const failed = (error: AppError) => { if (error.kind === 'forbidden') void reload() }
    return {
      mode: 'live',
      storage: sessionStore(),
      userId,
      groupId,
      checkIn: async ({ requestId, periodDate, answer, question }) => {
        const result = await api.checkIn({
          group_id: groupId, request_id: requestId, expected_period_date: periodDate,
          answer, expected_question: question,
        })
        if (!result.ok) {
          // Show the current period or question before explaining the refusal.
          await reload()
          if (answer !== undefined) void reloadFeed()
          return result
        }
        patch((page) => applyCheckIn(page, result.data))
        const posted = result.data.answer
        if (posted) {
          add(posted)
          onAnswer(posted.id)
        }
        void reload()
        void reloadFeed()
        return { ok: true, data: { answer: posted } }
      },
      post: async ({ requestId, body, parentId }) => {
        const before = currentPage()?.check_in
        const result = await api.createPost({ group_id: groupId, request_id: requestId, body, parent_id: parentId })
        if (!result.ok) {
          failed(result.error)
          return result
        }
        add(result.data)
        const after = await reload()
        void reloadFeed()
        return { ok: true, data: { post: result.data, credit: after ? postCredit(before, after.check_in) : 'none' } }
      },
      findSent,
      react: async (postId, active) => {
        const pinned = currentPage()?.pin?.post
        const listed = findPost(currentItems(), postId)
        const post = listed ?? (pinned?.id === postId ? pinned : undefined)
        if (!post) return null
        const error = await react(post, active)
        if (error) failed(error)
        // The pinned copy comes with the page.
        else if (pinned?.id === postId) await reload()
        return error
      },
      pin: async (postId) => {
        const result = await api.pinPost({ post_id: postId })
        if (!result.ok) failed(result.error)
        await reload()
        return result.ok ? null : result.error
      },
      unpin: async () => {
        const result = await api.unpinPost({ group_id: groupId })
        if (!result.ok) failed(result.error)
        await reload()
        return result.ok ? null : result.error
      },
      refreshFeed: () => {
        void reloadFeed()
        void reload()
      },
      loadOlder: () => void loadOlder(),
    }
  }, [userId, groupId, onAnswer, reload, patch, currentPage, reloadFeed, loadOlder, findSent, add, react, currentItems])
}

// Reading sessionStorage itself can throw when storage is blocked.
function sessionStore(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}
