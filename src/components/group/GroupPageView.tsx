// The group page. It draws what it is given and acts only through
// ActionsContext, so previews can show it with sample data.
import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import type { GroupPage } from '../../lib/api/types.ts'
import { compose } from '../../lib/page/compose.ts'
import CommunityRegion from '../community/CommunityRegion.tsx'
import GoalRegions from '../goals/GoalRegions.tsx'
import LiveAnnouncer from '../motion/LiveAnnouncer.tsx'
import AccountabilityRegion from './AccountabilityRegion.tsx'
import IdentityHeader from './IdentityHeader.tsx'
import type { CommunityState } from './actions.ts'

type Props = {
  page: GroupPage
  community: CommunityState
  focusCheckIn: boolean
  // Arrived here with text waiting in the composer.
  focusComposer?: boolean
  onOpenMembers: () => void
  prayerBoard?: ReactNode
  // One column whatever the screen, for a preview in part of it.
  stacked?: boolean
}

// One column below 1200 px; above it, community sits beside participation.
// The DOM keeps the one-column order at every width.
export default function GroupPageView({ page, community, focusCheckIn, focusComposer, onOpenMembers, prayerBoard, stacked }: Props) {
  const layout = compose(page)
  return (
    <LiveAnnouncer>
      <Box sx={{
        display: 'grid', gap: 2, alignItems: 'start',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: stacked ? 'minmax(0, 1fr)' : 'minmax(0, 8fr) minmax(0, 4fr)' },
      }}>
        <Box data-region="identity" sx={{ gridColumn: '1 / -1' }}>
          <IdentityHeader page={page} onOpenMembers={onOpenMembers} />
        </Box>
        <Stack spacing={2.5}>
          <Box data-region="accountability">
            <AccountabilityRegion page={page} layout={layout} community={community} focusCheckIn={focusCheckIn} />
          </Box>
          {prayerBoard}
          <GoalRegions page={page} layout={layout} />
        </Stack>
        <Box data-region="community">
          <CommunityRegion page={page} community={community} focusComposer={focusComposer} />
        </Box>
      </Box>
    </LiveAnnouncer>
  )
}
