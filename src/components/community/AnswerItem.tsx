// A guided check-in answer: the question it answered, then the answer.
import Spa from '@mui/icons-material/Spa'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { formatDate } from '../../lib/page/format.ts'
import type { Thread } from '../../lib/page/feed.ts'
import Byline from './Byline.tsx'
import PinButton from './PinButton.tsx'
import ReplyThread from './ReplyThread.tsx'

export default function AnswerItem({ item }: { item: Thread }) {
  return (
    <Stack spacing={1}>
      <Byline id={`byline-${item.id}`} author={item.author_name} isYou={item.author_is_you} createdAt={item.created_at} action={<PinButton postId={item.id} />}
        label={(
          <Typography variant="caption" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'sprout.main', fontWeight: 700 }}>
            <Spa sx={{ fontSize: 14 }} />
            Check-in{item.period_date && ` · ${formatDate(item.period_date)}`}
          </Typography>
        )} />
      <Box sx={{ borderLeft: 4, borderColor: 'sprout.main', bgcolor: 'sprout.soft', borderRadius: 0.5, px: 1.5, py: 1 }}>
        <Typography variant="body2" sx={{ fontStyle: 'italic', mb: 0.5 }}>{item.prompt}</Typography>
        <Typography sx={{ whiteSpace: 'pre-wrap' }}>{item.body}</Typography>
      </Box>
      <ReplyThread post={item} replies={item.replies} subject="this answer" />
    </Stack>
  )
}
