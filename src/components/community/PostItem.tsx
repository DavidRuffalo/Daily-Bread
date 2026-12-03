import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { Thread } from '../../lib/page/feed.ts'
import Byline from './Byline.tsx'
import PinButton from './PinButton.tsx'
import ReplyThread from './ReplyThread.tsx'

export default function PostItem({ item }: { item: Thread }) {
  return (
    <Stack spacing={1}>
      <Byline id={`byline-${item.id}`} author={item.author_name} isYou={item.author_is_you} createdAt={item.created_at}
        action={<PinButton postId={item.id} />} />
      <Typography sx={{ whiteSpace: 'pre-wrap' }}>{item.body}</Typography>
      <ReplyThread post={item} replies={item.replies} subject="this post" />
    </Stack>
  )
}
