// A campaign reaching its target. The system creates it once; it has no author.
import Flag from '@mui/icons-material/Flag'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { Link } from 'react-router'
import type { Thread } from '../../lib/page/feed.ts'
import { dayLabel, localDateOf } from '../../lib/page/format.ts'
import { totalOf } from '../../lib/page/goals.ts'
import { useActions } from '../group/actions.ts'
import { rise } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'
import Burst from '../viz/Burst.tsx'
import PinButton from './PinButton.tsx'
import ReplyThread from './ReplyThread.tsx'
import { useCommunity } from './context.ts'

export default function CelebrationItem({ item, isNew }: { item: Thread; isNew: boolean }) {
  const { zone, today } = useCommunity()
  const { groupId } = useActions()
  const entering = useInitial(isNew)
  const goal = item.celebration
  return (
    <Stack spacing={1} sx={(theme) => ({
      animation: entering ? `${rise} ${theme.motion.celebrate}ms ease-out both` : 'none',
    })}>
      <Stack sx={{ alignItems: 'center', textAlign: 'center', bgcolor: 'campaign.soft', borderRadius: 1, p: 1.5, pt: 0.5 }}>
        <Stack direction="row" sx={{ alignSelf: 'stretch', alignItems: 'center', justifyContent: 'space-between', gap: 1, minHeight: 44 }}>
          <Typography variant="caption" sx={{ fontWeight: 800 }}>
            Target reached · {dayLabel(localDateOf(item.created_at, zone), today)}
          </Typography>
          <PinButton postId={item.id} />
        </Stack>
        <Box sx={{ position: 'relative', width: 64, height: 64, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: 'campaign.main', color: 'campaign.contrastText' }}>
          <Flag sx={{ fontSize: 34 }} />
          {entering && <Burst />}
        </Box>
        <Typography component="h4" variant="h6" id={`byline-${item.id}`} sx={{ fontWeight: 800, lineHeight: 1.3, mt: 1 }}>
          {goal ? `${goal.name} reached its goal` : 'A goal was reached'}
        </Typography>
        {goal && <Typography>{totalOf(goal.total, goal.unit)} of {totalOf(goal.target, goal.unit)}, together.</Typography>}
        {goal && (
          <Button component={Link} to={`/groups/${groupId}/goals/${goal.goal_id}`} color="campaign" sx={{ minHeight: 44 }}>
            See the goal
          </Button>
        )}
      </Stack>
      <ReplyThread post={item} replies={item.replies} subject="this celebration" />
    </Stack>
  )
}
