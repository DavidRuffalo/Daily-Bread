// How goal interactions reach the outside world. Pages supply these, on the
// group page and on a goal's own page, so components never call the database.
import { createContext, useContext } from 'react'
import type { AppError } from '../../lib/api/errors.ts'
import type { ActivityKind, LocalDate, RecordResult } from '../../lib/api/types.ts'
import type { PostCredit } from '../../lib/page/feed.ts'
import type { Outcome } from '../group/actions.ts'

export type RecordInput = {
  requestId: string
  date: LocalDate
  kind: ActivityKind
  amount?: number
  response?: string
  prompt?: string
}

export type Recorded = {
  result: RecordResult
  // What the record did for this period's check-in.
  credit: PostCredit
  // Names of the goals and campaigns whose target this record reached.
  reached: { id: string; name: string }[]
}

export type GoalActions = {
  mode: 'live' | 'preview'
  storage: Storage | null
  userId: string
  groupId: string
  record: (goalId: string, input: RecordInput) => Promise<Outcome<Recorded>>
  // Asks the server whether a record with this id exists; undefined if it
  // could not be asked.
  findRecord: (goalId: string, requestId: string) => Promise<boolean | undefined>
  voidRecord: (activityId: string) => Promise<AppError | null>
  setTarget: (goalId: string, target: number) => Promise<AppError | null>
  // Puts text in the community composer. Nothing is posted.
  share: (text: string) => void
  // Takes the viewer to an unanswered check-in question.
  answerCheckIn: () => void
}

export const GoalActionsContext = createContext<GoalActions | null>(null)

export function useGoalActions(): GoalActions {
  const actions = useContext(GoalActionsContext)
  if (!actions) throw new Error('useGoalActions must be used inside GoalActionsContext')
  return actions
}
