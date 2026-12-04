// Connects goal interactions to the database. After a write the returned goal is
// shown at once, then the page reloads: one record can change check-in state,
// sprints, and group figures.
import { useMemo } from 'react'
import type { GoalActions } from '../components/goals/actions.ts'
import { api } from '../lib/api'
import type { AppError } from '../lib/api/errors.ts'
import { postCredit } from '../lib/page/feed.ts'
import { applyGoal, findGoal } from '../lib/page/goals.ts'
import { sessionStore } from './sessionStore.ts'
import type { useGroupPage } from './useGroupPage.ts'

type Sources = {
  userId: string
  groupId: string
  group: ReturnType<typeof useGroupPage>
  // Something else on screen may now be out of date.
  onChanged: () => void
  share: (text: string) => void
  answerCheckIn: () => void
}

export function useGoalWrites({ userId, groupId, group, onChanged, share, answerCheckIn }: Sources): GoalActions {
  const { refresh: reload, patch, current: currentPage } = group

  return useMemo(() => {
    const settle = async () => {
      const page = await reload()
      onChanged()
      return page
    }
    return {
      mode: 'live',
      storage: sessionStore(),
      userId,
      groupId,
      record: async (goalId, { requestId, date, kind, amount, response, prompt }) => {
        const before = currentPage()?.check_in
        const result = await api.recordGoalActivity({
          goal_id: goalId, request_id: requestId, expected_local_date: date, kind, amount, response,
          expected_prompt: prompt,
        })
        if (!result.ok) {
          // Show the current day, question or state before explaining the refusal.
          await settle()
          return result
        }
        patch((page) => applyGoal(page, result.data.goal))
        const after = await settle()
        const reached = result.data.achieved_goal_ids.map((id) => ({
          id, name: (after && findGoal(after, id)?.name) || result.data.goal.name,
        }))
        return {
          ok: true,
          data: { result: result.data, reached, credit: after ? postCredit(before, after.check_in) : 'none' },
        }
      },
      findRecord: async (goalId, requestId) => {
        const result = await api.getGoalHistory({ goal_id: goalId })
        return result.ok ? result.data.records.some((record) => record.id === requestId) : undefined
      },
      voidRecord: async (activityId): Promise<AppError | null> => {
        const result = await api.voidGoalActivity({ activity_id: activityId })
        await settle()
        return result.ok ? null : result.error
      },
      setTarget: async (goalId, target) => {
        const result = await api.setMyGoalTarget({ goal_id: goalId, target })
        if (result.ok) patch((page) => applyGoal(page, result.data))
        await settle()
        return result.ok ? null : result.error
      },
      share,
      answerCheckIn,
    }
  }, [userId, groupId, reload, patch, currentPage, onChanged, share, answerCheckIn])
}
