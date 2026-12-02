import RefreshIcon from '@mui/icons-material/Refresh'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { feedLimit, statusLabels, type CheckIn } from '../../lib/checkIns'
import { relativeTime } from '../../lib/relativeTime'
import { weeklyDate } from '../../lib/weeklyCheckIns'

type Props = {
  checkIns: CheckIn[]
  userId: string
  loading: boolean
  loadError: string
  onRefresh: () => void
}

// The group's latest check-ins, newest first.
export default function CheckInFeed({ checkIns, userId, loading, loadError, onRefresh }: Props) {
  return (
    <Stack component="section" spacing={2} aria-labelledby="feed-heading">
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 id="feed-heading">Recent check-ins</h2>
        <Button startIcon={<RefreshIcon />} onClick={onRefresh} disabled={loading}>Refresh</Button>
      </Stack>
      {loading ? (
        <Stack spacing={1} role="status" aria-label="Loading check-ins">
          <Skeleton variant="rounded" height={88} />
          <Skeleton variant="rounded" height={88} />
        </Stack>
      ) : loadError ? (
        <Alert severity="error" action={<Button color="inherit" onClick={onRefresh}>Try again</Button>}>
          {loadError}
        </Alert>
      ) : checkIns.length === 0 ? (
        <Typography color="text.secondary">No check-ins yet. Be the first to share an update.</Typography>
      ) : (
        <>
          <Stack component="ul" spacing={1.5} sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {checkIns.map((checkIn) => <FeedItem key={checkIn.id} checkIn={checkIn} isYou={checkIn.user_id === userId} />)}
          </Stack>
          <Typography variant="body2" color="text.secondary">Showing the latest {feedLimit} check-ins.</Typography>
        </>
      )}
    </Stack>
  )
}

function FeedItem({ checkIn, isYou }: { checkIn: CheckIn; isYou: boolean }) {
  const onTrack = checkIn.status === 'on_track'
  return (
    <Stack component="li" spacing={1} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2 }}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography sx={{ fontWeight: 600 }}>{checkIn.author_name}{isYou ? ' (you)' : ''}</Typography>
        <Chip size="small" label={statusLabels[checkIn.status]} color={onTrack ? 'secondary' : 'warning'} variant="outlined" />
        <Typography variant="body2" color="text.secondary" sx={{ ml: 'auto' }}>
          <time dateTime={checkIn.created_at} title={new Date(checkIn.created_at).toLocaleString()}>
            {relativeTime(checkIn.created_at)}
          </time>
        </Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap' }}>
        Question: {checkIn.prompt}
      </Typography>
      {checkIn.weekly_period && (
        <Typography variant="body2" color="text.secondary">
          Week of {weeklyDate(checkIn.weekly_period.opens_at, checkIn.weekly_period.time_zone, false)}
        </Typography>
      )}
      <Typography sx={{ whiteSpace: 'pre-wrap' }}>{checkIn.note}</Typography>
    </Stack>
  )
}
