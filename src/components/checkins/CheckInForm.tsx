import { useRef, useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { supabase } from '../../lib/supabase'
import { statusLabels, type CheckIn, type CheckInStatus } from '../../lib/checkIns'

type Props = {
  groupId: string
  prompt: string
  // True until the question is available.
  disabled: boolean
  onPosted: (checkIn: CheckIn) => void
  weekly?: { opensAt: string | null; reload: () => void }
}

const weeklyConflicts: Record<string, string> = {
  weekly_period_closed: 'This weekly period has closed. Review the available period before posting. Your draft has been kept.',
  weekly_prompt_changed: 'The weekly question changed. Review the new question before posting. Your draft has been kept.',
  weekly_already_submitted: 'You already submitted an answer for this week.',
  weekly_request_conflict: 'This request was already used. Review the current check-in before posting again.',
}

// Posts a check-in answering the group's current question. A retry after an
// unconfirmed attempt reuses the same id, and a changed question keeps the draft.
export default function CheckInForm({ groupId, prompt, disabled, onPosted, weekly }: Props) {
  const [status, setStatus] = useState<CheckInStatus | ''>('')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [message, setMessage] = useState('')
  const request = useRef<{ id: string; status: CheckInStatus; note: string; prompt: string; opensAt: string | null } | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || disabled || (weekly && !weekly.opensAt)) return
    setSubmitError('')
    setMessage('')
    const trimmedNote = note.trim()
    if (!status || Array.from(trimmedNote).length < 1 || Array.from(trimmedNote).length > 1000) {
      setSubmitError('Choose a status and write an update between 1 and 1,000 characters.')
      return
    }

    setSubmitting(true)
    try {
      if (!request.current || request.current.status !== status || request.current.note !== trimmedNote) {
        request.current = { id: crypto.randomUUID(), status, note: trimmedNote, prompt, opensAt: weekly?.opensAt ?? null }
      }
      const args = {
        target_group_id: groupId,
        check_in_id: request.current.id,
        check_in_status: status,
        check_in_note: trimmedNote,
        expected_prompt: request.current.prompt,
      }
      const { data, error } = weekly
        ? await supabase.rpc('submit_weekly_check_in', { ...args, expected_opens_at: request.current.opensAt })
        : await supabase.rpc('submit_check_in', args).single<CheckIn>()
      if (error) {
        if (weekly && error.code === 'PT409' && Object.hasOwn(weeklyConflicts, error.details ?? '')) {
          request.current = null
          setSubmitError(weeklyConflicts[error.details])
          weekly.reload()
        } else if (error.code === '42501') setSubmitError('You must be signed in and belong to this group to post a check-in.')
        else if (error.code === '22023') setSubmitError('Choose a status and write an update between 1 and 1,000 characters.')
        else if (error.code === 'P0002') {
          request.current = null
          setSubmitError('The check-in question has changed. Select Refresh in Recent check-ins and review the new question before posting. Your draft has been kept.')
        }
        else setSubmitError('Unable to confirm your check-in. Check your connection and try again. Your draft has been kept.')
        return
      }

      onPosted(data as CheckIn)
      setStatus('')
      setNote('')
      request.current = null
      setMessage('Check-in posted.')
    } catch {
      setSubmitError('Unable to confirm your check-in. Check your connection and try again. Your draft has been kept.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Stack component="form" id={weekly ? 'weekly-answer-form' : 'check-in-form'} spacing={2} onSubmit={handleSubmit}
      aria-labelledby={weekly ? 'weekly-check-in-heading' : 'check-in-heading'} aria-busy={submitting}>
      {!weekly && <h2 id="check-in-heading" tabIndex={-1} data-group-section>Check in</h2>}
      {prompt && (
        <Typography sx={{ fontWeight: 600, whiteSpace: 'pre-wrap' }}>{prompt}</Typography>
      )}
      <TextField
        select
        label="How are you doing?"
        required
        value={status}
        disabled={submitting}
        onChange={(event) => {
          setStatus(event.target.value as CheckInStatus)
          setSubmitError('')
          setMessage('')
        }}
      >
        {Object.entries(statusLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
      </TextField>
      <TextField
        label="Your update"
        required
        multiline
        minRows={3}
        helperText="Between 1 and 1,000 characters. Visible to members of this group, with your display name."
        value={note}
        disabled={submitting}
        onChange={(event) => {
          setNote(event.target.value)
          setSubmitError('')
          setMessage('')
        }}
      />
      <Button type="submit" variant="contained" sx={{ alignSelf: 'flex-start' }}
        disabled={submitting || disabled || !status || !note.trim()}>
        {submitting ? 'Posting...' : weekly ? 'Post weekly check-in' : 'Post check-in'}
      </Button>
      {submitError && <Alert severity="error">{submitError}</Alert>}
      {message && <Alert severity="success" role="status">{message}</Alert>}
    </Stack>
  )
}
