// Records on a goal, with removal while the period still allows a correction.
import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { AppError } from '../../lib/api/errors.ts'
import type { ActivityRecord, GoalItem, LocalDate } from '../../lib/api/types.ts'
import { dayLabel, formatTime } from '../../lib/page/format.ts'
import { recordText } from '../../lib/page/goals.ts'
import { useAnnounce } from '../motion/announce.ts'
import { useGoalActions } from './actions.ts'

type Props = { goal: GoalItem; records: ActivityRecord[]; today: LocalDate; zone: string }

export default function RecordList({ goal, records, today, zone }: Props) {
  return (
    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
      {records.map((record) => <Record key={record.id} goal={goal} record={record} today={today} zone={zone} />)}
    </Box>
  )
}

function Record({ goal, record, today, zone }: { goal: GoalItem; record: ActivityRecord; today: LocalDate; zone: string }) {
  const actions = useGoalActions()
  const announce = useAnnounce()
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<AppError | null>(null)
  const label = recordText(goal, record)
  const when = `${dayLabel(record.local_date, today)}, ${formatTime(record.occurred_at, zone)}`

  async function remove() {
    setRemoving(true)
    setError(null)
    const failed = await actions.voidRecord(record.id)
    setRemoving(false)
    if (failed) return setError(failed)
    announce('Record removed. Your check-in credit stays.')
  }

  return (
    <Box component="li" data-record={record.id} sx={{ py: 1, borderTop: 1, borderColor: 'divider' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>{label}</Typography>
          <Typography variant="caption" color="text.secondary">{when}</Typography>
        </Box>
        {record.can_correct && !confirming && (
          <Button size="small" color="inherit" onClick={() => setConfirming(true)} sx={{ minHeight: 44 }}
            aria-label={`Remove ${label}, ${when}`}>
            Remove
          </Button>
        )}
      </Stack>
      {record.response && (
        <Box sx={{ borderLeft: 3, borderColor: 'divider', pl: 1.5, my: 0.5 }}>
          {record.response_prompt && (
            <Typography variant="caption" color="text.secondary" component="p">{record.response_prompt}</Typography>
          )}
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{record.response}</Typography>
        </Box>
      )}
      {confirming && record.can_correct && (
        <Stack spacing={1} sx={{ bgcolor: 'neutral.soft', borderRadius: 1, p: 1.5 }}>
          <Typography variant="body2">Remove this record? Any check-in credit it earned stays.</Typography>
          <Stack direction="row" spacing={1}>
            <Button variant="contained" color="inherit" onClick={() => void remove()} disabled={removing} autoFocus sx={{ minHeight: 44 }}>
              {removing ? 'Removing…' : 'Remove record'}
            </Button>
            <Button color="inherit" onClick={() => setConfirming(false)} disabled={removing} sx={{ minHeight: 44 }}>Keep</Button>
          </Stack>
        </Stack>
      )}
      {error && <Alert severity="error">{error.message}</Alert>}
    </Box>
  )
}
