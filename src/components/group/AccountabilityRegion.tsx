// Checking in and seeing the group do it: the action, who has, the selected
// widgets, and the way into the conversation.
import { Link } from 'react-router'
import CalendarMonth from '@mui/icons-material/CalendarMonth'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import type { GroupPage } from '../../lib/api/types.ts'
import type { PageLayout } from '../../lib/page/compose.ts'
import { findPost, isThread } from '../../lib/page/feed.ts'
import CheckInCard from '../checkin/CheckInCard.tsx'
import DiscussionShortcut from '../community/DiscussionShortcut.tsx'
import ContentCard from '../layout/ContentCard.tsx'
import { Participation, WidgetGrid } from '../widgets/render.tsx'
import { useActions, type CommunityState } from './actions.ts'

type Props = { page: GroupPage; layout: PageLayout; community: CommunityState; focusCheckIn: boolean }

export default function AccountabilityRegion({ page, layout, community, focusCheckIn }: Props) {
  const { mode, groupId } = useActions()
  const { check_in: checkIn } = page
  const answer = community.items.find((item) => isThread(item) && item.type === 'check_in_answer'
    && item.author_is_you && item.period_date === checkIn.period?.date)
  const pinned = page.pin?.post ?? null

  return (
    <Stack spacing={2}>
      <ContentCard>
        <Stack spacing={2.5}>
          <Box sx={{ containerType: 'inline-size', containerName: 'accountability' }}>
            <Box sx={{
              display: 'grid', gap: 3, alignItems: 'start', gridTemplateColumns: 'minmax(0, 1fr)',
              ...(layout.participation && { '@container accountability (min-width: 560px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } }),
            }}>
              <CheckInCard checkIn={checkIn} today={page.today} zone={page.time_zone} focusOnArrival={focusCheckIn}
                answerId={answer?.id ?? null} sentBody={(id) => findPost(community.items, id)?.body ?? undefined} />
              {layout.participation && <Participation checkIn={checkIn} />}
            </Box>
          </Box>
          <DiscussionShortcut pinned={pinned} latest={community.items[0] ?? null} />
          {mode === 'live' && (
            <Button component={Link} to={`/groups/${groupId}/history`} startIcon={<CalendarMonth />}
              sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
              Check-in history
            </Button>
          )}
        </Stack>
      </ContentCard>
      <WidgetGrid keys={layout.tiles} checkIn={checkIn} />
    </Stack>
  )
}
