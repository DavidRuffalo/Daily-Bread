import { Link } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import LinearProgress from '@mui/material/LinearProgress'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import ContentCard from '../components/layout/ContentCard'
import PageHeading from '../components/layout/PageHeading'
import ScriptureChallenge from '../components/today/ScriptureChallenge'
import { useTodayRoutine } from '../hooks/useTodayRoutine'

const habits = [
  { key: 'read', label: 'Read the Bible' },
  { key: 'pray', label: 'Prayed' },
  { key: 'reflect', label: 'Reflected' },
] as const
const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' })
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' })
const dayNumber = new Intl.DateTimeFormat(undefined, { day: 'numeric', timeZone: 'UTC' })

export default function TodayPage() {
  const { load, routine, saving, saveError, refresh, setHabit } = useTodayRoutine()
  const completed = routine?.days.find((day) => day.day === routine.day)?.habits ?? []

  return (
    <Stack spacing={2}>
      <PageHeading title="Today" />
      {load.state === 'loading' && <ContentCard><Typography role="status">Loading your routine…</Typography></ContentCard>}
      {load.state === 'unavailable' && <Alert severity="info">Today will be available after the database update.</Alert>}
      {load.state === 'error' && (
        <Alert severity="error" action={<Button color="inherit" onClick={refresh}>Try again</Button>}>
          Unable to load your routine.
        </Alert>
      )}
      {saveError && <Alert severity="error">{saveError}</Alert>}
      {routine && (
        <Box sx={{ display: 'grid', gap: 2, alignItems: 'start',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' } }}>
          <ContentCard>
            <Stack component="section" aria-labelledby="today-routine-heading" spacing={2} aria-busy={saving}>
              <Stack spacing={0.5}>
                <Typography id="today-routine-heading" component="h2" variant="h5">Your daily routine</Typography>
                <Typography variant="body2" color="text.secondary">
                  {dateLabel.format(new Date(routine.day))} · {routine.time_zone}
                </Typography>
              </Stack>
              <Stack spacing={0.5}>
                <Typography role="status">{completed.length} of {habits.length} complete</Typography>
                <LinearProgress aria-label="Daily routine progress" color="secondary" variant="determinate"
                  value={100 * completed.length / habits.length} sx={{ borderRadius: 1 }} />
              </Stack>
              <Stack>
                {habits.map(({ key, label }) => (
                  <FormControlLabel key={key} label={label}
                    control={<Checkbox color="secondary" checked={completed.includes(key)}
                      slotProps={{ input: { 'aria-disabled': saving } }}
                      onChange={(_, checked) => { void setHabit(key, checked) }} />} />
                ))}
              </Stack>
            </Stack>
          </ContentCard>
          <ContentCard>
            <Stack component="section" aria-labelledby="routine-history-heading" spacing={1.5}>
              <Typography id="routine-history-heading" component="h2" variant="h6">Last seven days</Typography>
              <Box component="ul" aria-label="Daily routine history"
                sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.5, m: 0, p: 0, listStyle: 'none' }}>
                {routine.days.map(({ day, habits: dayHabits }) => {
                  const date = new Date(day)
                  return (
                    <Stack component="li" key={day} aria-label={`${dateLabel.format(date)}, ${dayHabits.length} of ${habits.length} complete`}
                      sx={{ alignItems: 'center', bgcolor: day === routine.day ? 'action.selected' : 'background.default',
                        borderRadius: 1, py: 1, textAlign: 'center' }}>
                      <Typography variant="caption">{weekday.format(date)}</Typography>
                      <Typography variant="body2">{dayNumber.format(date)}</Typography>
                      <Typography variant="caption" color="text.secondary">{dayHabits.length}/{habits.length}</Typography>
                    </Stack>
                  )
                })}
              </Box>
            </Stack>
          </ContentCard>
        </Box>
      )}
      {routine && <ScriptureChallenge day={routine.day} readToday={completed.includes('read')} refreshToday={refresh} />}
      <ContentCard>
        <Stack component="section" aria-labelledby="today-group-heading" spacing={1} sx={{ alignItems: 'flex-start' }}>
          <Typography id="today-group-heading" component="h2" variant="h6">Group check-in</Typography>
          {routine && <Typography color="text.secondary">
            {routine.checked_in_today ? 'You checked in with a group today.' : 'You haven’t checked in with a group today.'}
          </Typography>}
          <Button component={Link} to="/" variant="outlined">My groups</Button>
        </Stack>
      </ContentCard>
    </Stack>
  )
}
