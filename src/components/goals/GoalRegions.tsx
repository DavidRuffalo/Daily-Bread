// The goal regions of a group page, in the order compose() decided. A region
// with nothing in it is not drawn.
import Add from '@mui/icons-material/Add'
import History from '@mui/icons-material/History'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { GroupPage } from '../../lib/api/types.ts'
import type { PageLayout } from '../../lib/page/compose.ts'
import GoalContainer from './GoalContainer.tsx'
import MemberGoals from './MemberGoals.tsx'
import { useGoalActions } from './actions.ts'

export default function GoalRegions({ page, layout }: { page: GroupPage; layout: PageLayout }) {
  const { groupId, mode } = useGoalActions()
  const { featured, shared, personal } = layout
  const here = new Set([...page.goals, ...page.personal_goals].map((goal) => goal.id))
  const context = { today: page.today, zone: page.time_zone }
  const container = (goal: GroupPage['goals'][number]) => (
    <GoalContainer key={goal.id} goal={goal} {...context} sourceHere={!!goal.source && here.has(goal.source.id)} />
  )
  const own = personal?.yours ?? []
  const others = personal?.others ?? []
  const hasPersonal = own.length > 0 || others.length > 0

  const canAdd = personal?.canAdd ?? false
  if (!featured && !shared.length && !hasPersonal && !canAdd) return null
  return (
    <>
      {featured && <Region region="featured" title="Featured">{container(featured)}</Region>}
      {shared.length > 0 && (
        <Region region="shared" title={featured ? 'More shared goals' : 'Shared goals'}>{shared.map(container)}</Region>
      )}
      {(hasPersonal || canAdd) && (
        <Region region="personal" title="Personal goals">
          {own.length > 0 && (
            <Stack component="section" spacing={1} aria-label="Your goals">
              <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 700 }}>Your goals</Typography>
              <Stack spacing={2}>{own.map(container)}</Stack>
            </Stack>
          )}
          {canAdd && (
            <Button component={Link} to={`/groups/${groupId}/goals/new?variant=personal`} variant="outlined" startIcon={<Add />}
              sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
              Add your goal
            </Button>
          )}
          {others.map((member) => <MemberGoals key={member.creator.member_id} member={member} {...context} />)}
        </Region>
      )}
      {mode === 'live' && (
        <Button component={Link} to={`/groups/${groupId}/goals/archive`} startIcon={<History />}
          sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
          Past goals and campaigns
        </Button>
      )}
    </>
  )
}

function Region({ region, title, children }: { region: string; title: string; children: ReactNode }) {
  return (
    <Box component="section" data-region={region} aria-labelledby={`${region}-heading`}>
      <Typography component="h2" variant="h6" id={`${region}-heading`} sx={{ fontWeight: 800, mb: 1 }}>{title}</Typography>
      <Stack spacing={2}>{children}</Stack>
    </Box>
  )
}
