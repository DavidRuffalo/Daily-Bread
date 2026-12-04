// Recording progress on one goal. The typed amount and response, and the id of
// an unconfirmed attempt, are kept across reloads, so trying again after a lost
// connection records once.
import { useEffect, useState } from 'react'
import { useDraft } from '../../hooks/useDraft.ts'
import { needsNewRequestId, toAppError } from '../../lib/api/errors.ts'
import type { AppError } from '../../lib/api/errors.ts'
import type { ActivityKind, GoalItem, LocalDate } from '../../lib/api/types.ts'
import { draftKey } from '../../lib/page/drafts.ts'
import { quantity } from '../../lib/page/goals.ts'
import { useAnnounce } from '../motion/announce.ts'
import { useGoalActions, type Recorded } from './actions.ts'

export type Entry = { kind: ActivityKind; amount?: number }

export type Feedback = {
  // Distinguishes one success from the next.
  turn: number
  message: string
  recorded: Recorded | null
  entry: Entry | null
  // What was written, offered for sharing.
  response: string
}

export function savedMessage(goal: Pick<GoalItem, 'unit'>, entry: Entry): string {
  if (entry.kind === 'incomplete') return 'Saved as “not yet”.'
  if (entry.kind === 'complete') return 'Marked done.'
  const amount = quantity(entry.amount ?? 0, goal.unit)
  return entry.kind === 'add' ? `Saved: +${amount}.` : `Saved: ${amount}.`
}

export function useGoalEntry(goal: GoalItem, today: LocalDate) {
  const actions = useGoalActions()
  const announce = useAnnounce()
  const key = (field: string) => draftKey(actions.userId, actions.groupId, `goal:${goal.id}:${field}`)
  const amount = useDraft(actions.storage, key('amount'))
  const response = useDraft(actions.storage, key('response'))
  const attempt = useDraft(actions.storage, key('attempt'))
  const [sending, setSending] = useState<Entry | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  // A reload that shows the record settles an attempt whose response was lost.
  const pendingId = attempt.attempt?.id
  const arrived = !!pendingId && !!goal.me?.records.some((record) => record.id === pendingId)
  const { clear: clearAttempt } = attempt
  const { clear: clearAmount } = amount
  const { clear: clearResponse } = response
  useEffect(() => {
    if (!arrived || sending) return
    clearAttempt()
    clearAmount()
    clearResponse()
  }, [arrived, sending, clearAttempt, clearAmount, clearResponse])

  function succeed(entry: Entry, text: string, recorded: Recorded | null, message?: string) {
    attempt.clear()
    amount.clear()
    response.clear()
    setError(null)
    const words = message ?? savedMessage(goal, entry)
    setFeedback((last) => ({ turn: (last?.turn ?? 0) + 1, message: words, recorded, entry, response: text }))
    const credit = recorded?.credit === 'counted' ? ' Counted as your check-in.' : ''
    const reached = recorded?.reached.map((item) => ` ${item.name} reached its target.`).join('') ?? ''
    announce(`${words}${credit}${reached}`)
  }

  // Returns true once the entry is known to be saved.
  async function submit(entry: Entry): Promise<boolean> {
    if (sending) return false
    setSending(entry)
    setError(null)
    setFeedback(null)
    const takesResponse = goal.response.mode !== 'none'
    const text = takesResponse ? response.current().text.trim() : ''
    const payload = {
      date: today, kind: entry.kind, amount: entry.amount,
      response: text || undefined, prompt: text ? goal.response.prompt ?? '' : undefined,
    }
    try {
      // A different earlier attempt may have arrived. Find out before adding to it.
      const earlier = attempt.current().attempt
      if (earlier && earlier.payload !== JSON.stringify(payload)) {
        const found = await actions.findRecord(goal.id, earlier.id)
        if (found === undefined) {
          setError(toAppError(null))
          return false
        }
        if (found) {
          attempt.clear()
          setError({
            kind: 'conflict', key: null, fields: [],
            message: 'Your earlier entry was saved. Check the total, then submit again if you meant to add this too.',
          })
          return false
        }
      }
      const requestId = attempt.begin(payload)
      const outcome = await actions.record(goal.id, { requestId, ...payload })
      if (outcome.ok) {
        succeed(entry, text, outcome.data)
        return true
      }
      if (outcome.error.kind === 'uncertain' && await actions.findRecord(goal.id, requestId)) {
        succeed(entry, text, null)
        return true
      }
      if (needsNewRequestId(outcome.error)) attempt.renew()
      setError(outcome.error)
      return false
    } finally {
      setSending(null)
    }
  }

  return {
    amountText: amount.text,
    setAmountText: (text: string) => { amount.setText(text); setError(null) },
    responseText: response.text,
    setResponseText: (text: string) => { response.setText(text); setError(null) },
    sending,
    error,
    feedback,
    dismiss: () => setFeedback(null),
    submit,
  }
}

export type GoalEntry = ReturnType<typeof useGoalEntry>
