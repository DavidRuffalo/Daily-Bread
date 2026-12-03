// Today's discussion, chosen by the owner. It leaves at midnight in the group's
// time zone; the post itself stays in the feed.
import PushPin from '@mui/icons-material/PushPin'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { PostView } from '../../lib/api/types.ts'
import { pinnedId, postElementId } from '../group/actions.ts'
import Byline from './Byline.tsx'
import PinButton from './PinButton.tsx'
import ReplyThread from './ReplyThread.tsx'

export default function PinnedDiscussion({ post, replies }: { post: PostView; replies: PostView[] }) {
  return (
    <Box component="section" id={pinnedId} tabIndex={-1} aria-labelledby="pinned-heading"
      sx={{ border: 2, borderColor: 'harvest.main', bgcolor: 'harvest.soft', borderRadius: 1.5, p: { xs: 1.5, sm: 2 }, scrollMarginTop: 80 }}>
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <PushPin fontSize="small" sx={{ color: 'harvest.main' }} />
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography component="h3" variant="subtitle1" id="pinned-heading" sx={{ fontWeight: 800, lineHeight: 1.3 }}>
              Today’s discussion
            </Typography>
            <Typography variant="caption">Pinned until midnight</Typography>
          </Box>
          <PinButton postId={post.id} />
        </Stack>
        <Box component="article" id={postElementId(post.id)} tabIndex={-1} aria-labelledby={`byline-${post.id}`}>
          <Stack spacing={1}>
            <Byline id={`byline-${post.id}`} withDay author={post.author_name} isYou={post.author_is_you}
              createdAt={post.created_at} />
            {post.prompt && <Typography variant="body2" sx={{ fontStyle: 'italic' }}>{post.prompt}</Typography>}
            <Typography variant="h6" component="p" sx={{ whiteSpace: 'pre-wrap', fontWeight: 500 }}>
              {post.body ?? (post.celebration && `${post.celebration.name} reached its goal`)}
            </Typography>
            <ReplyThread post={post} replies={replies} alwaysOpen subject="discussion" />
          </Stack>
        </Box>
      </Stack>
    </Box>
  )
}
