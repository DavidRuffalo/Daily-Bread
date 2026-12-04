// A goal's own interaction, with the response it may ask for and the result.
// It stays mounted when the controls give way to a finished state, so the
// result of the last record is still said.
import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalItem, LocalDate } from '../../lib/api/types.ts'
import { closedReason } from '../../lib/page/goals.ts'
import AddAction from './AddAction.tsx'
import CompleteAction from './CompleteAction.tsx'
import EntryFeedback from './EntryFeedback.tsx'
import ResponsePanel from './ResponsePanel.tsx'
import UpdateAction from './UpdateAction.tsx'
import { useGoalEntry, type Entry } from './useGoalEntry.ts'

export default function GoalActionArea({ goal, today, zone }: { goal: GoalItem; today: LocalDate; zone: string }) {
  const entry = useGoalEntry(goal, today)
  const [pending, setPending] = useState<Entry | null>(null)
  // Buttons render only for someone who may record now.
  const active = goal.can_participate
  const waiting = active ? pending : null
  const busy = entry.sending !== null || waiting !== null
  const reason = closedReason(goal, today, zone)
  const ownTextKept = active && !waiting && goal.response.mode !== 'none' && !!entry.responseText

  function choose(next: Entry) {
    if (goal.response.mode === 'none') void entry.submit(next)
    else {
      entry.dismiss()
      setPending(next)
    }
  }

  async function confirm() {
    if (pending && await entry.submit(pending)) setPending(null)
  }

  const props = { goal, active, busy, onChoose: choose }
  return (
    <Stack spacing={1.5} aria-busy={entry.sending !== null}>
      {goal.method === 'complete' && <CompleteAction {...props} />}
      {goal.method === 'add' && <AddAction {...props} entry={entry} />}
      {goal.method === 'update' && <UpdateAction {...props} entry={entry} />}
      {waiting && (
        <ResponsePanel goal={goal} entry={waiting} text={entry.responseText} sending={entry.sending !== null}
          onChange={entry.setResponseText} onConfirm={() => void confirm()} onCancel={() => setPending(null)} />
      )}
      {entry.sending && !waiting && (
        <Typography variant="body2" role="status" sx={{ textAlign: 'center' }}>Saving…</Typography>
      )}
      {entry.error && <Alert severity={entry.error.kind === 'conflict' ? 'info' : 'error'}>{entry.error.message}</Alert>}
      {ownTextKept && <Typography variant="body2" color="text.secondary">Your unsent response is kept.</Typography>}
      {entry.feedback && (
        <EntryFeedback key={entry.feedback.turn} goal={goal} feedback={entry.feedback} onDismiss={entry.dismiss} />
      )}
      {reason && <Typography variant="body2" color="text.secondary">{reason}</Typography>}
    </Stack>
  )
}
