import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import VolunteerActivism from '@mui/icons-material/VolunteerActivism'
import VolunteerActivismOutlined from '@mui/icons-material/VolunteerActivismOutlined'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useDraft } from '../hooks/useDraft'
import { api } from '../lib/api'
import type { Result } from '../lib/api/client'
import { prayerBodyLimit } from '../lib/api/community'
import type { PrayerRequest } from '../lib/api/community'
import { needsNewRequestId } from '../lib/api/errors'
import { formatDateTime } from '../lib/page/format'
import ContentCard from './layout/ContentCard'

type Props = {
  request: PrayerRequest
  timeZone: string
  busy: boolean
  save: <T>(operation: () => Promise<Result<T>>, patch: ((request: PrayerRequest, result: T) => Partial<PrayerRequest>) | null) =>
    Promise<Result<T> | undefined>
}

const messageStyle = { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }

export default function PrayerRequestCard({ request, timeZone, busy, save }: Props) {
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmWithdraw, setConfirmWithdraw] = useState(false)
  const [withdrawError, setWithdrawError] = useState('')
  const draft = useDraft(null, 'prayer-update')
  const editorId = useId()
  const withdrawTitleId = useId()
  const withdrawDescriptionId = useId()
  const editorToggle = useRef<HTMLButtonElement>(null)
  const answered = request.answered_at !== null

  async function togglePrayer() {
    if (busy) return
    setError('')
    setNotice('')
    const result = await save(
      () => api.setGroupPrayerResponse({ target_request_id: request.id, active: !request.prayed }),
      (_, response) => response,
    )
    if (result && !result.ok) setError('Could not confirm your response. Try again.')
  }

  async function toggleAnswered() {
    if (busy) return
    setError('')
    setNotice('')
    const result = await save(
      () => api.setGroupPrayerAnswered({ target_request_id: request.id, answered: !answered }),
      (_, status) => status,
    )
    if (result?.ok) setNotice(result.data.answered_at ? 'Prayer marked answered.' : 'Prayer request reopened.')
    else if (result) setError(result.error.message)
  }

  async function postUpdate(event: FormEvent) {
    event.preventDefault()
    const body = draft.current().text.trim()
    if (busy || !body || body.length > prayerBodyLimit) return
    setError('')
    setNotice('')
    const result = await save(
      () => api.postGroupPrayerUpdate({ target_request_id: request.id, update_id: draft.begin(body), update_body: body }),
      (current, update) => ({
        updates: current.updates.some(item => item.id === update.id) ? current.updates : [...current.updates, update],
      }),
    )
    if (result?.ok) {
      draft.clear()
      setEditing(false)
      editorToggle.current?.focus()
      setNotice('Update shared.')
    } else if (result) {
      if (needsNewRequestId(result.error)) draft.renew()
      setError(result.error.message)
    }
  }

  async function withdraw() {
    if (busy) return
    setWithdrawError('')
    const result = await save(() => api.withdrawGroupPrayerRequest({ target_request_id: request.id }), null)
    if (result && !result.ok) {
      setWithdrawError(result.error.kind === 'uncertain'
        ? 'Could not confirm withdrawal. Try again.'
        : result.error.message)
    }
  }

  return (
    <ContentCard tint="sprout.soft">
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="subtitle2" sx={{ overflowWrap: 'anywhere', minWidth: 0 }}>{request.author_name}</Typography>
        {answered && <Chip size="small" label="Answered" />}
      </Stack>
      <Typography component="time" dateTime={request.created_at} variant="body2" color="text.secondary">
        {formatDateTime(request.created_at, timeZone)}
      </Typography>
      <Typography sx={{ ...messageStyle, mt: 1 }}>{request.body}</Typography>
      {request.updates.length > 0 && (
        <Stack component="ul" aria-label="Prayer updates" spacing={1}
          sx={{ listStyle: 'none', pl: 1.5, mt: 1.5, mb: 0, borderLeft: 2, borderColor: 'divider' }}>
          {request.updates.map(update => (
            <li key={update.id}>
              <Typography variant="caption" component="time" dateTime={update.created_at} color="text.secondary">
                Updated {formatDateTime(update.created_at, timeZone)}
              </Typography>
              <Typography sx={messageStyle}>{update.body}</Typography>
            </li>
          ))}
        </Stack>
      )}

      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', mt: 1 }}>
        <Button aria-disabled={busy} aria-pressed={request.prayed} onClick={() => void togglePrayer()}
          startIcon={request.prayed ? <VolunteerActivism /> : <VolunteerActivismOutlined />}
          color={request.prayed ? 'secondary' : 'inherit'} sx={{ minHeight: 44 }}>
          I prayed
        </Button>
        <Typography variant="body2" color="text.secondary" role="status">
          {request.prayer_count} {request.prayer_count === 1 ? 'prayer' : 'prayers'}
        </Typography>
        {request.mine && (
          <>
            <Button ref={editorToggle} aria-expanded={editing} aria-controls={editing ? editorId : undefined}
              onClick={() => setEditing(!editing)}
              sx={{ minHeight: 44 }}>
              {editing ? 'Hide update editor' : 'Add update'}
            </Button>
            <Button aria-disabled={busy} onClick={() => void toggleAnswered()} sx={{ minHeight: 44 }}>
              {answered ? 'Reopen request' : 'Mark answered'}
            </Button>
            <Button color="error" aria-disabled={busy} sx={{ minHeight: 44 }} onClick={() => {
              if (busy) return
              setWithdrawError('')
              setConfirmWithdraw(true)
            }}>
              Withdraw request
            </Button>
          </>
        )}
      </Stack>
      {editing && request.mine && (
        <Stack id={editorId} component="form" onSubmit={postUpdate} spacing={1} sx={{ mt: 1 }}>
          <TextField label="Prayer update" required multiline minRows={2} maxRows={8}
            value={draft.text} onChange={event => { draft.setText(event.target.value); setError(''); setNotice('') }}
            helperText="Visible to members of this group."
            slotProps={{ htmlInput: { maxLength: prayerBodyLimit, readOnly: busy } }}
          />
          <Button type="submit" variant="outlined" disabled={busy || !draft.text.trim()} sx={{ alignSelf: 'start' }}>
            Share update
          </Button>
        </Stack>
      )}
      {error && <Typography color="error" variant="body2" role="alert">{error}</Typography>}
      {notice && <Typography variant="body2" role="status">{notice}</Typography>}
      {confirmWithdraw && (
        <Dialog open onClose={() => { if (!busy) setConfirmWithdraw(false) }}
          aria-labelledby={withdrawTitleId} aria-describedby={withdrawDescriptionId}>
          <DialogTitle id={withdrawTitleId}>Withdraw prayer request?</DialogTitle>
          <DialogContent>
            <DialogContentText id={withdrawDescriptionId}>
              The request, its updates, and its prayer responses will be removed from the group board. Withdrawal is permanent.
            </DialogContentText>
            {withdrawError && <Typography color="error" role="alert" sx={{ mt: 1 }}>{withdrawError}</Typography>}
          </DialogContent>
          <DialogActions>
            <Button autoFocus disabled={busy} onClick={() => setConfirmWithdraw(false)}>Cancel</Button>
            <Button color="error" variant="contained" aria-disabled={busy} onClick={() => void withdraw()}>
              Withdraw
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </ContentCard>
  )
}
