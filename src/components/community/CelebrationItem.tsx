// A campaign reaching its target. The system creates it once; it has no author.
import Agriculture from '@mui/icons-material/Agriculture'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { Thread } from '../../lib/page/feed.ts'
import { dayLabel, localDateOf } from '../../lib/page/format.ts'
import { rise } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'
import Basket from '../viz/Basket.tsx'
import PinButton from './PinButton.tsx'
import ReplyThread from './ReplyThread.tsx'
import { useCommunity } from './context.ts'

export default function CelebrationItem({ item, isNew }: { item: Thread; isNew: boolean }) {
  const { zone, today } = useCommunity()
  const entering = useInitial(isNew)
  const goal = item.celebration
  const unit = goal?.unit ? ` ${goal.unit}` : ''
  return (
    <Stack spacing={1} sx={(theme) => ({
      animation: entering ? `${rise} ${theme.motion.celebrate}ms ease-out both` : 'none',
    })}>
      <Stack sx={{ alignItems: 'center', textAlign: 'center', bgcolor: 'harvest.soft', borderRadius: 1, p: 1.5, pt: 0.5 }}>
        <Stack direction="row" sx={{ alignSelf: 'stretch', alignItems: 'center', justifyContent: 'space-between', gap: 1, minHeight: 44 }}>
          <Typography variant="caption" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'harvest.main', fontWeight: 800 }}>
            <Agriculture sx={{ fontSize: 16 }} />
            Harvest · {dayLabel(localDateOf(item.created_at, zone), today)}
          </Typography>
          <PinButton postId={item.id} />
        </Stack>
        <Basket total={Math.max(goal?.total ?? 0, 121)} />
        <Typography component="h4" variant="h6" id={`byline-${item.id}`} sx={{ fontWeight: 800, lineHeight: 1.3, mt: 1 }}>
          {goal ? `${goal.name} reached its goal` : 'A goal was reached'}
        </Typography>
        {goal && <Typography>{goal.total}{unit} of {goal.target}{unit}, together.</Typography>}
      </Stack>
      <ReplyThread post={item} replies={item.replies} subject="this harvest" />
    </Stack>
  )
}
