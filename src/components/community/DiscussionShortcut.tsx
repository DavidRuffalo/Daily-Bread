// A way from the top of the page to the conversation, at every width.
import ForumOutlined from '@mui/icons-material/ForumOutlined'
import PushPin from '@mui/icons-material/PushPin'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import type { FeedItem, PostView } from '../../lib/api/types.ts'
import { displayName } from '../../lib/page/format.ts'
import { communityId, goTo, pinnedId } from '../group/actions.ts'

export default function DiscussionShortcut({ pinned, latest }: { pinned: PostView | null; latest: FeedItem | null }) {
  const shown = pinned ?? latest
  const text = !shown ? 'Start the conversation'
    : shown.type === 'celebration' ? `${shown.celebration?.name ?? 'A goal'} reached its goal`
      : shown.body ?? ''
  const title = pinned ? 'Today’s discussion' : latest ? 'Latest in the community' : 'Community'
  const author = shown && shown.type !== 'celebration' ? `${displayName(shown.author_name)}: ` : ''
  const Icon = pinned ? PushPin : ForumOutlined
  return (
    <ButtonBase onClick={() => goTo(pinned ? pinnedId : communityId)} focusRipple
      sx={{
        width: '100%', justifyContent: 'flex-start', textAlign: 'left', gap: 1.5, p: 1.5, borderRadius: 1, minHeight: 56,
        bgcolor: pinned ? 'harvest.soft' : 'soil.soft',
        '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'primary.main' },
      }}>
      <Icon sx={{ color: pinned ? 'harvest.main' : 'soil.main' }} />
      <Box component="span" sx={{ minWidth: 0 }}>
        <Typography component="span" variant="body2" sx={{ display: 'block', fontWeight: 800 }}>{title}</Typography>
        <Typography component="span" variant="body2" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {author}{text}
        </Typography>
      </Box>
    </ButtonBase>
  )
}
