import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import Accordion from '@mui/material/Accordion'
import AccordionDetails from '@mui/material/AccordionDetails'
import AccordionSummary from '@mui/material/AccordionSummary'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useDraft } from '../hooks/useDraft'
import { api } from '../lib/api'
import type { Result } from '../lib/api/client'
import { prayerBodyLimit } from '../lib/api/community'
import type { PrayerRequest } from '../lib/api/community'
import { needsNewRequestId } from '../lib/api/errors'
import PrayerRequestCard from './PrayerRequestCard'

type Props = { groupId: string; groupName: string; timeZone: string }
const pageSize = 20

export default function PrayerBoard(props: Props) {
  return (
    <Accordion variant="outlined" disableGutters slotProps={{ transition: { mountOnEnter: true } }}>
      <AccordionSummary id="prayer-board-heading" aria-controls="prayer-board-content" expandIcon={<ExpandMoreIcon />}>
        <Typography variant="h6" component="span">Prayer board</Typography>
      </AccordionSummary>
      <AccordionDetails>
        <PrayerRequests {...props} />
      </AccordionDetails>
    </Accordion>
  )
}

function PrayerRequests({ groupId, groupName, timeZone }: Props) {
  const [requests, setRequests] = useState<PrayerRequest[] | null>(null)
  const [next, setNext] = useState<PrayerRequest | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [posting, setPosting] = useState(false)
  const [postError, setPostError] = useState('')
  const [notice, setNotice] = useState('')
  const [changingRequest, setChangingRequest] = useState(false)
  const composer = useRef<HTMLTextAreaElement>(null)
  const draft = useDraft(null, 'prayer-request')
  const busy = loading || posting || changingRequest

  const load = useCallback((before: PrayerRequest | null = null, signal?: AbortSignal) => {
    return api.getGroupPrayerRequests({
      target_group_id: groupId,
      ...(before && { before_created_at: before.created_at, before_id: before.id }),
    }, signal).then(result => {
      if (signal?.aborted) return
      if (result.ok) {
        const page = result.data.slice(0, pageSize)
        setRequests(previous => before ? [...(previous ?? []), ...page] : page)
        setNext(result.data.length > pageSize ? page[page.length - 1] : null)
      } else {
        if (result.error.kind === 'forbidden' || result.error.kind === 'signed_out') {
          setRequests(null)
          setNext(null)
        }
        setLoadError(result.error.key === 'rpc_unavailable'
          ? 'The prayer board will be available after the database update.'
          : result.error.message)
      }
      setLoading(false)
    })
  }, [groupId])

  useEffect(() => {
    const request = new AbortController()
    void load(null, request.signal)
    return () => request.abort()
  }, [load])

  function loadNextPage() {
    setLoading(true)
    setLoadError('')
    void load(next)
  }

  async function post(event: FormEvent) {
    event.preventDefault()
    const body = draft.current().text.trim()
    if (busy || !body || body.length > prayerBodyLimit) return
    setPosting(true)
    setPostError('')
    setNotice('')
    const result = await api.postGroupPrayerRequest({
      target_group_id: groupId, request_id: draft.begin(body), request_body: body,
    })
    if (result.ok) {
      setRequests(previous => [result.data, ...(previous ?? []).filter(request => request.id !== result.data.id)])
      draft.clear()
      setNotice('Prayer request shared.')
    } else {
      if (needsNewRequestId(result.error)) draft.renew()
      if (result.error.kind === 'forbidden' || result.error.kind === 'signed_out') {
        setRequests(null)
        setNext(null)
        setLoadError(result.error.message)
      } else {
        setPostError(result.error.message)
      }
    }
    setPosting(false)
  }

  async function changeRequest<T>(id: string, operation: () => Promise<Result<T>>,
    patch: ((request: PrayerRequest, result: T) => Partial<PrayerRequest>) | null) {
    if (busy) return
    setChangingRequest(true)
    const result = await operation()
    if ((result.ok && patch === null) || (!result.ok && result.error.key === 'prayer_request_withdrawn')) {
      setRequests(previous => previous?.filter(item => item.id !== id) ?? null)
      setNotice('Prayer request withdrawn.')
      requestAnimationFrame(() => composer.current?.focus())
    } else if (result.ok && patch) {
      setRequests(previous => previous?.map(item => item.id === id ? { ...item, ...patch(item, result.data) } : item) ?? null)
    } else if (!result.ok && (result.error.kind === 'forbidden' || result.error.kind === 'signed_out')) {
      setRequests(null)
      setNext(null)
      setLoadError(result.error.message)
    }
    setChangingRequest(false)
    return result
  }

  return (
    <Stack spacing={2}>
      {requests && (
        <>
          <Stack component="form" onSubmit={post} spacing={1.5}>
            <TextField
              label="Prayer request"
              inputRef={composer}
              value={draft.text}
              onChange={event => {
                draft.setText(event.target.value)
                setPostError('')
                setNotice('')
              }}
              slotProps={{
                htmlInput: { maxLength: prayerBodyLimit, readOnly: posting },
                formHelperText: { sx: { overflowWrap: 'anywhere' } },
              }}
              multiline
              minRows={3}
              maxRows={8}
              required
              helperText={`Members of ${groupName} can read your request and see your name.`}
            />
            <Button type="submit" variant="contained" disabled={busy || !draft.text.trim()} sx={{ alignSelf: 'start' }}>
              {posting ? 'Sharing…' : 'Share request'}
            </Button>
            {postError && <Alert severity="error">{postError}</Alert>}
            {notice && <Typography role="status">{notice}</Typography>}
          </Stack>
          {requests.length === 0 && <Typography color="text.secondary">No prayer requests yet.</Typography>}
          {requests.length > 0 && (
            <Stack component="ul" aria-label="Prayer requests" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {requests.map(request => (
                <li key={request.id}>
                  <PrayerRequestCard request={request} timeZone={timeZone} busy={busy}
                    save={(operation, patch) => changeRequest(request.id, operation, patch)} />
                </li>
              ))}
            </Stack>
          )}
          {next && !loadError && (
            <Button disabled={busy} onClick={loadNextPage} sx={{ alignSelf: 'start' }}>
              Load older requests
            </Button>
          )}
        </>
      )}
      {loading && <Typography role="status">Loading prayer requests…</Typography>}
      {loadError && (
        <Alert severity="error" action={<Button color="inherit" disabled={busy} onClick={loadNextPage}>Retry</Button>}>
          {loadError}
        </Alert>
      )}
    </Stack>
  )
}
