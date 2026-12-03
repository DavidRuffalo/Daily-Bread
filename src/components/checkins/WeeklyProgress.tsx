import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { supabase } from '../../lib/supabase'
import { weeklyDate } from '../../lib/weeklyCheckIns'

type CompletedWeek = { weekly_opens_at: string; weekly_time_zone: string }
type Result = { key: string; count: number; weeks: CompletedWeek[] } | { key: string; failed: true }
const recentWeekLimit = 4

export default function WeeklyProgress({ groupId, userId, refreshAttempt }: {
  groupId: string
  userId: string
  refreshAttempt: number
}) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const key = `${groupId}|${userId}|${refreshAttempt}|${attempt}`
  const progress = result?.key === key ? result : null

  useEffect(() => {
    const request = new AbortController()

    async function loadProgress() {
      try {
        // The weekly uniqueness constraint makes each matching row a completed week.
        const { data, count, error } = await supabase.from('check_ins')
          .select('weekly_opens_at, weekly_time_zone', { count: 'exact' })
          .eq('group_id', groupId)
          .eq('user_id', userId)
          .not('weekly_opens_at', 'is', null)
          .order('weekly_opens_at', { ascending: false })
          .limit(recentWeekLimit)
          .abortSignal(request.signal)
          .returns<CompletedWeek[]>()
        if (request.signal.aborted) return
        if (error || count === null) {
          setResult({ key, failed: true })
          return
        }
        setResult({ key, count, weeks: data })
      } catch {
        if (!request.signal.aborted) setResult({ key, failed: true })
      }
    }

    void loadProgress()
    return () => request.abort()
  }, [groupId, userId, key])

  return (
    <Stack component="section" spacing={1} aria-labelledby="weekly-progress-heading">
      <Typography id="weekly-progress-heading" component="h3" variant="subtitle1" sx={{ fontWeight: 700 }}>
        Your weekly progress
      </Typography>
      {!progress ? (
        <Typography variant="body2" role="status">Loading weekly progress…</Typography>
      ) : 'failed' in progress ? (
        <Alert severity="error" action={<Button color="inherit" onClick={() => setAttempt((current) => current + 1)}>Retry</Button>}>
          Unable to load your weekly progress.
        </Alert>
      ) : progress.count === 0 ? (
        <Typography variant="body2" color="text.secondary">Your completed weeks will appear here.</Typography>
      ) : (
        <>
          <Typography variant="body2" role="status">
            {progress.count} {progress.count === 1 ? 'week' : 'weeks'} checked in
          </Typography>
          <Stack component="ul" aria-label="Recent completed weeks" direction="row" useFlexGap spacing={1}
            sx={{ flexWrap: 'wrap', listStyle: 'none', p: 0, m: 0 }}>
            {progress.weeks.map(({ weekly_opens_at, weekly_time_zone }) => (
              <Box component="li" key={weekly_opens_at}
                sx={{ bgcolor: 'action.selected', borderRadius: 1, px: 1, py: 0.5 }}>
                <Typography component="time" dateTime={weekly_opens_at} variant="body2">
                  {weeklyDate(weekly_opens_at, weekly_time_zone, false)}
                </Typography>
              </Box>
            ))}
          </Stack>
        </>
      )}
    </Stack>
  )
}
