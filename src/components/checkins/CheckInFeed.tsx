import { useEffect, useRef, useState, type Ref } from 'react'
import RefreshIcon from '@mui/icons-material/Refresh'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { historyFilterLabels, statusLabels, type CheckIn, type HistoryFilter } from '../../lib/checkIns'
import { relativeTime } from '../../lib/relativeTime'
import { weeklyDate } from '../../lib/weeklyCheckIns'
import DownloadCheckIns from './DownloadCheckIns'

type Props = {
  checkIns: CheckIn[]
  groupId: string
  userId: string
  loading: boolean
  loadError: string
  onRefresh: () => void
  filter: HistoryFilter
  onFilterChange: (filter: HistoryFilter) => void
  hasOlder: boolean
  loadingOlder: boolean
  olderLoadError: string
  onLoadOlder: () => Promise<string | undefined>
}

// The group's check-ins, newest first.
export default function CheckInFeed({
  checkIns, groupId, userId, loading, loadError, onRefresh, filter, onFilterChange,
  hasOlder, loadingOlder, olderLoadError, onLoadOlder,
}: Props) {
  const [firstOlderId, setFirstOlderId] = useState<string>()
  const firstOlderItem = useRef<HTMLLIElement>(null)

  useEffect(() => {
    firstOlderItem.current?.focus()
  }, [firstOlderId])

  return (
    <Stack component="section" spacing={2} aria-labelledby="feed-heading">
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 id="feed-heading" tabIndex={-1} data-group-section>Recent check-ins</h2>
        <Button startIcon={<RefreshIcon />} onClick={() => { setFirstOlderId(undefined); onRefresh() }}
          disabled={loading || loadingOlder}>
          Refresh
        </Button>
      </Stack>
      <TextField id="check-in-history-filter" select size="small" label="Show check-ins" value={filter}
        slotProps={{ select: { native: true } }} sx={{ alignSelf: 'flex-start', minWidth: 180 }}
        onChange={(event) => {
          setFirstOlderId(undefined)
          onFilterChange(event.target.value as HistoryFilter)
        }}>
        {Object.entries(historyFilterLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </TextField>
      <DownloadCheckIns groupId={groupId} userId={userId} />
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
        <Typography color="text.secondary" role="status">
          {filter === 'all' ? 'No check-ins yet. Be the first to share an update.' : 'No check-ins match this filter.'}
        </Typography>
      ) : (
        <>
          <Stack component="ul" spacing={1.5} sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {checkIns.map((checkIn) => (
              <FeedItem key={checkIn.id} checkIn={checkIn} isYou={checkIn.user_id === userId}
                focusRef={checkIn.id === firstOlderId ? firstOlderItem : undefined} />
            ))}
          </Stack>
          {olderLoadError && <Alert severity="error">{olderLoadError}</Alert>}
          {hasOlder && (
            <Button variant="outlined" aria-disabled={loadingOlder} onClick={async () => {
              const firstId = await onLoadOlder()
              if (firstId) setFirstOlderId(firstId)
            }}>
              {loadingOlder ? 'Loading older check-ins…' : 'Load older check-ins'}
            </Button>
          )}
        </>
      )}
    </Stack>
  )
}

function FeedItem({ checkIn, isYou, focusRef }: { checkIn: CheckIn; isYou: boolean; focusRef?: Ref<HTMLLIElement> }) {
  const onTrack = checkIn.status === 'on_track'
  return (
    <Stack component="li" ref={focusRef} tabIndex={focusRef ? -1 : undefined} spacing={1}
      sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2 }}>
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
