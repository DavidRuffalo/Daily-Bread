// Goals and campaigns that have been put away. Their history stays readable.
import { Link, useParams } from 'react-router'
import ArrowBack from '@mui/icons-material/ArrowBack'
import ChevronRight from '@mui/icons-material/ChevronRight'
import Flag from '@mui/icons-material/Flag'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { accentIcons } from '../components/goals/methodIcons.ts'
import { GroupError, GroupLoading, GroupMissing } from '../components/GroupUnavailable'
import ContentCard from '../components/layout/ContentCard'
import PageHeading from '../components/layout/PageHeading'
import { useArchivedGoals } from '../hooks/useArchivedGoals.ts'
import { useGroupPage } from '../hooks/useGroupPage.ts'
import type { ArchivedGoal } from '../lib/api/types.ts'
import { displayName, formatDate, localDateOf } from '../lib/page/format.ts'
import { goalAccent, kindLabel, methodLabels } from '../lib/page/goals.ts'
import { uuidPattern } from '../lib/page/ids.ts'

export default function ArchivedGoalsPage({ userId }: { userId: string }) {
  const { groupId = '' } = useParams()
  if (!uuidPattern.test(groupId)) return <GroupMissing />
  return <Archive key={`${userId}-${groupId}`} groupId={groupId} />
}

function Archive({ groupId }: { groupId: string }) {
  const group = useGroupPage(groupId)
  const archive = useArchivedGoals(groupId)
  if (group.status === 'missing') return <GroupMissing />
  if (group.status === 'error' || (archive.failed && !archive.goals)) {
    return <GroupError onRetry={() => { group.retry(); void archive.retry() }} />
  }
  if (!group.page || !archive.goals) return <GroupLoading />
  const { page } = group

  return (
    <Stack spacing={2}>
      <PageHeading title={`${page.group.name}: past goals and campaigns`} />
      <Button component={Link} to={`/groups/${groupId}`} startIcon={<ArrowBack />} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
        {page.group.name}
      </Button>
      {archive.goals.length === 0 ? (
        <ContentCard>
          <Typography>Nothing here yet. Goals and campaigns appear once they are archived.</Typography>
        </ContentCard>
      ) : (
        <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}>
          {archive.goals.map((goal) => (
            <li key={goal.id}><Card goal={goal} groupId={groupId} zone={page.time_zone} /></li>
          ))}
        </Box>
      )}
    </Stack>
  )
}

function Card({ goal, groupId, zone }: { goal: ArchivedGoal; groupId: string; zone: string }) {
  const color = goalAccent(goal)
  const Icon = accentIcons[color]
  const day = (instant: string) => formatDate(localDateOf(instant, zone), { month: 'short', day: 'numeric', year: 'numeric' })
  return (
    <ContentCard>
      <Stack spacing={1.5} sx={{ alignItems: 'flex-start' }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Box aria-hidden="true" sx={{ width: 44, height: 44, flexShrink: 0, borderRadius: 1, display: 'grid', placeItems: 'center', bgcolor: `${color}.soft`, color: `${color}.main` }}>
            <Icon />
          </Box>
          <Box>
            <Typography variant="overline" sx={{ lineHeight: 1.5, fontWeight: 800 }}>
              {kindLabel(goal)}{goal.creator && !goal.creator.is_you ? ` · ${displayName(goal.creator.display_name)}` : ''}
            </Typography>
            <Typography component="h2" variant="h6" sx={{ fontWeight: 700, lineHeight: 1.25 }}>{goal.name}</Typography>
          </Box>
        </Stack>
        <Typography variant="body2">
          {methodLabels[goal.method]}. Ran {day(goal.activated_at)} to {day(goal.archived_at)}.
        </Typography>
        {goal.achieved_at && <Chip size="small" color="campaign" icon={<Flag />} label={`Reached ${day(goal.achieved_at)}`} />}
        <Button component={Link} to={`/groups/${groupId}/goals/${goal.id}`} endIcon={<ChevronRight />}
          aria-label={`Open ${goal.name}`} sx={{ minHeight: 44 }}>
          Open
        </Button>
      </Stack>
    </ContentCard>
  )
}
