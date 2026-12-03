import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { type CheckIn } from '../../lib/checkIns'
import { supabase } from '../../lib/supabase'
import { weeklyDate, type WeeklyView } from '../../lib/weeklyCheckIns'
import CheckInForm from './CheckInForm'
import WeeklyProgress from './WeeklyProgress'
import ContentCard from '../layout/ContentCard'

type Action = 'enable' | 'pause' | 'resume' | 'change_time_zone'

export default function WeeklyCheckIn({ groupId, userId, question, onPosted }: {
  groupId: string
  userId: string
  question: string
  onPosted: (checkIn: CheckIn) => void
}) {
  const [view, setView] = useState<WeeklyView | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const { data, error } = await supabase.rpc('get_weekly_check_in', { target_group_id: groupId })
          .abortSignal(controller.signal)
        if (controller.signal.aborted) return
        if (error) throw error
        setView(data as WeeklyView)
      } catch {
        if (!controller.signal.aborted) setLoadError('Unable to load the weekly check-in.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    void load()
    return () => controller.abort()
  }, [groupId, question, attempt])

  function reload() {
    setLoading(true)
    setLoadError('')
    setAttempt((current) => current + 1)
  }

  async function save(action: Action, timeZone?: string) {
    if (!view || saving || loading) return
    setSaving(true)
    setSaveError('')
    try {
      const { data, error } = await supabase.rpc('set_weekly_check_in_schedule', {
        target_group_id: groupId,
        action,
        expected_revision: view.revision,
        ...(timeZone === undefined ? {} : { time_zone: timeZone }),
      })
      if (error?.code === '22023') {
        setSaveError('Enter an IANA time zone such as America/Chicago or UTC.')
      } else if (error?.code === 'PT409') {
        setSaveError('The schedule changed. Review the refreshed settings before saving again.')
        reload()
      } else if (error) {
        throw error
      } else {
        setView(data as WeeklyView)
      }
    } catch {
      setSaveError('Unable to confirm the schedule change. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  const hidden = view?.state === 'unscheduled' && !view.can_manage
  if (hidden) return null
  const period = view?.period

  return (
    <ContentCard>
      <Stack component="section" aria-labelledby="weekly-check-in-heading" spacing={2}>
        <Typography component="h2" variant="h6" id="weekly-check-in-heading">Weekly check-in</Typography>
        {loadError ? (
          <Alert severity="warning" action={<Button color="inherit" onClick={reload}>Retry</Button>}>{loadError}</Alert>
        ) : view ? <WeeklyStatus view={view} /> : <Typography role="status">Loading weekly check-in…</Typography>}
        <Box hidden={view?.state !== 'open' || !period}>
          <CheckInForm groupId={groupId} prompt={view?.prompt ?? ''} disabled={loading || !!loadError}
            weekly={{ opensAt: period?.opens_at ?? null, reload }}
            onPosted={(checkIn) => { onPosted(checkIn); reload() }} />
        </Box>
        {view && view.state !== 'unscheduled' && (
          <>
            <Divider />
            <WeeklyProgress groupId={groupId} userId={userId} refreshAttempt={attempt} />
          </>
        )}
        {view?.can_manage && (
          <>
            <Divider />
            <WeeklyScheduleControls key={view.time_zone ?? 'unscheduled'} view={view}
              disabled={saving || loading || !!loadError} onSave={save} />
          </>
        )}
        {saveError && <Alert severity="error">{saveError}</Alert>}
        {view && !loadError && <Button sx={{ alignSelf: 'flex-start' }} disabled={loading || saving} onClick={reload}>Refresh weekly check-in</Button>}
      </Stack>
    </ContentCard>
  )
}

function WeeklyStatus({ view }: { view: WeeklyView }) {
  if (view.period) {
    const { opens_at, closes_at, time_zone } = view.period
    return (
      <Stack spacing={1}>
        {view.state === 'submitted' && <Alert severity="success" role="status">You submitted this week’s check-in.</Alert>}
        <Typography color="text.secondary">
          Week of {weeklyDate(opens_at, time_zone, false)}. Closes {weeklyDate(closes_at, time_zone)} ({time_zone}).
          {view.pauses_at && ' The schedule pauses when this week ends.'}
        </Typography>
      </Stack>
    )
  }
  if (view.next_opens_at && view.time_zone) {
    return <Typography>Starts {weeklyDate(view.next_opens_at, view.time_zone)} ({view.time_zone}).</Typography>
  }
  if (view.state === 'paused') return <Typography>Weekly check-ins are paused.</Typography>
  return <Typography>Weekly check-ins are off.</Typography>
}

function WeeklyScheduleControls({ view, disabled, onSave }: {
  view: WeeklyView
  disabled: boolean
  onSave: (action: Action, zone?: string) => void
}) {
  const [zone, setZone] = useState(view.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC')
  const savedZone = zone.trim()
  const canSetZone = view.state === 'unscheduled' || view.state === 'paused'

  return (
    <Stack spacing={1.5} sx={{ alignItems: 'flex-start' }}>
      {canSetZone && (
        <TextField label="Group time zone" value={zone} disabled={disabled} fullWidth
          onChange={(event) => setZone(event.target.value)} helperText="Use a name like America/Chicago or UTC." />
      )}
      {view.state === 'unscheduled' ? (
        <Button variant="outlined" disabled={disabled || !savedZone} onClick={() => onSave('enable', savedZone)}>
          Enable weekly check-ins
        </Button>
      ) : view.state === 'paused' ? (
        <>
          <Button variant="outlined" disabled={disabled || !savedZone || savedZone === view.time_zone}
            onClick={() => onSave('change_time_zone', savedZone)}>Save time zone</Button>
          <Button disabled={disabled || savedZone !== view.time_zone} onClick={() => onSave('resume')}>Resume weekly check-ins</Button>
        </>
      ) : (
        <Button variant="outlined" disabled={disabled || !!view.pauses_at} onClick={() => onSave('pause')}>
          {view.state === 'scheduled' ? 'Cancel weekly start' : 'Pause after this week'}
        </Button>
      )}
    </Stack>
  )
}
