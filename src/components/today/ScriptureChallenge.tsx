import { useEffect, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { supabase } from '../../lib/supabase'
import ContentCard from '../layout/ContentCard'

const goal = 7
type Challenge = { joined_on: string | null; completed_days: number }
type Result = { key: string; challenge: Challenge } | { key: string; state: 'error' | 'unavailable' }

export default function ScriptureChallenge({ day, readToday, refreshToday }: {
  day: string
  readToday: boolean
  refreshToday: () => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const writeRequest = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const focusAfterSave = useRef(false)
  const key = `${day}|${readToday}|${attempt}`
  const loaded = result?.key === key ? result : null
  const challenge = loaded && 'challenge' in loaded ? loaded.challenge : null
  const progress = Math.min(challenge?.completed_days ?? 0, goal)

  useEffect(() => {
    const controller = new AbortController()
    async function readChallenge() {
      try {
        const { data, error } = await supabase.rpc('get_scripture_challenge').abortSignal(controller.signal)
        if (controller.signal.aborted) return
        if (error) {
          const unavailable = ['PGRST202', '42883'].includes(error.code)
          setResult({ key, state: unavailable ? 'unavailable' : 'error' })
        } else {
          setResult({ key, challenge: data as Challenge })
        }
      } catch {
        if (!controller.signal.aborted) setResult({ key, state: 'error' })
      }
    }

    void readChallenge()
    return () => controller.abort()
  }, [key])

  useEffect(() => () => writeRequest.current?.abort(), [])

  useEffect(() => {
    if (!challenge || !focusAfterSave.current) return
    focusAfterSave.current = false
    heading.current?.focus()
  }, [challenge])

  async function setJoined(joined: boolean) {
    if (writeRequest.current) return
    const controller = new AbortController()
    writeRequest.current = controller
    setSaving(true)
    setSaveError('')
    try {
      const { error } = await supabase.rpc('set_scripture_challenge', {
        expected_day: day, joined,
      }).abortSignal(controller.signal)
      if (controller.signal.aborted) return
      if (error?.code === 'PT409') {
        refreshToday()
      } else if (error) {
        throw error
      } else {
        setConfirmLeave(false)
        focusAfterSave.current = true
        setAttempt((current) => current + 1)
      }
    } catch {
      if (!controller.signal.aborted) setSaveError('Unable to confirm the challenge change. Try again.')
    } finally {
      writeRequest.current = null
      if (!controller.signal.aborted) setSaving(false)
    }
  }

  if (loaded && 'state' in loaded && loaded.state === 'unavailable') return null

  return (
    <ContentCard>
      <Stack component="section" aria-labelledby="scripture-challenge-heading" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
        <Typography id="scripture-challenge-heading" ref={heading} component="h2" variant="h6" tabIndex={-1}>
          Seven days of Scripture
        </Typography>
        {!loaded ? (
          <Typography role="status">Loading your challenge…</Typography>
        ) : !challenge ? (
          <Alert severity="error" action={<Button color="inherit" onClick={() => setAttempt((current) => current + 1)}>Retry</Button>}>
            Unable to load your challenge.
          </Alert>
        ) : challenge.joined_on ? (
          <>
            <Typography role="status">{progress} of {goal} reading days{progress === goal ? ' · Challenge complete' : ''}</Typography>
            <LinearProgress aria-label="Scripture challenge progress" color="secondary" variant="determinate"
              value={100 * progress / goal} sx={{ width: '100%', borderRadius: 1 }} />
            <Button onClick={() => { setSaveError(''); setConfirmLeave(true) }}>Leave challenge</Button>
          </>
        ) : (
          <>
            <Typography color="text.secondary">
              Count each day you mark Read the Bible, starting on the day you join. Go at your own pace.
            </Typography>
            <Button variant="outlined" aria-disabled={saving} onClick={() => { void setJoined(true) }}>
              {saving ? 'Joining…' : 'Join challenge'}
            </Button>
          </>
        )}
        {saveError && !confirmLeave && <Alert severity="error">{saveError}</Alert>}
        <Dialog open={confirmLeave} onClose={() => { if (!saving) setConfirmLeave(false) }}
          aria-labelledby="leave-challenge-heading" aria-describedby="leave-challenge-description">
          <DialogTitle id="leave-challenge-heading">Leave this challenge?</DialogTitle>
          <DialogContent>
            <Stack spacing={1}>
              <DialogContentText id="leave-challenge-description">
                Leaving clears this challenge’s progress. You can join again to start a new one.
              </DialogContentText>
              {saveError && <Alert severity="error">{saveError}</Alert>}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button autoFocus disabled={saving} onClick={() => { setSaveError(''); setConfirmLeave(false) }}>Cancel</Button>
            <Button color="error" disabled={saving} onClick={() => { void setJoined(false) }}>
              {saving ? 'Leaving…' : 'Leave challenge'}
            </Button>
          </DialogActions>
        </Dialog>
      </Stack>
    </ContentCard>
  )
}
