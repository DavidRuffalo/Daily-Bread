import { Link, useParams } from 'react-router'
import ArrowBack from '@mui/icons-material/ArrowBack'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import HistoryCalendar from '../components/checkin/HistoryCalendar'
import { GroupError, GroupLoading, GroupMissing } from '../components/GroupUnavailable'
import ContentCard from '../components/layout/ContentCard'
import CheckInEntries from '../components/CheckInEntries'
import PageHeading from '../components/layout/PageHeading'
import { useCheckInHistory } from '../hooks/useCheckInHistory.ts'
import { formatDate } from '../lib/page/format.ts'
import { tally } from '../lib/page/history.ts'
import { uuidPattern } from '../lib/page/ids.ts'

export default function CheckInHistoryPage({ userId }: { userId: string }) {
  const { groupId = '' } = useParams()
  if (!uuidPattern.test(groupId)) return <GroupMissing />
  return <History key={`${userId}-${groupId}`} groupId={groupId} />
}

// Past periods, kept visibly apart from the one that is open now.
function History({ groupId }: { groupId: string }) {
  const { state, retry, loadEarlier } = useCheckInHistory(groupId)
  if (state.status === 'loading') return <GroupLoading />
  if (state.status === 'missing') return <GroupMissing />
  if (state.status !== 'ready') return <GroupError onRetry={retry} />

  const { page, history } = state
  const { checked, counted } = tally(history.periods)
  const earlier = history.from > history.first_date
  return (
    <Stack spacing={2}>
      <PageHeading title={`${page.group.name}: check-in history`} />
      <Button component={Link} to={`/groups/${groupId}`} startIcon={<ArrowBack />} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
        {page.group.name}
      </Button>
      <ContentCard>
        <Stack spacing={2}>
          <Typography component="h2" variant="h6" sx={{ fontWeight: 700 }}>Your past check-ins</Typography>
          <Typography>
            {counted === 0
              ? 'No finished periods yet. Results appear here as days and weeks close.'
              : `You checked in for ${checked} of ${counted} periods since ${formatDate(
                history.from > history.first_date ? history.from : history.first_date,
                { month: 'long', day: 'numeric' })}.`}
          </Typography>
          <HistoryCalendar history={history} zone={page.time_zone} />
          <CheckInEntries groupId={groupId} zone={page.time_zone} />
          {state.error && <Alert severity="error">{state.error}</Alert>}
          {earlier && (
            <Button onClick={loadEarlier} disabled={state.loadingEarlier} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
              {state.loadingEarlier ? 'Loading…' : 'Show earlier'}
            </Button>
          )}
        </Stack>
      </ContentCard>
      <Button component={Link} to={`/groups/${groupId}/goals/archive`} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
        Past goals and campaigns
      </Button>
    </Stack>
  )
}
