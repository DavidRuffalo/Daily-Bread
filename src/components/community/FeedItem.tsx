// One entry in the feed, by type.
import Box from '@mui/material/Box'
import type { FeedItem as Item } from '../../lib/api/types.ts'
import { isThread } from '../../lib/page/feed.ts'
import { postElementId } from '../group/actions.ts'
import { glow } from '../motion/animations.ts'
import AnswerItem from './AnswerItem.tsx'
import CelebrationItem from './CelebrationItem.tsx'
import LegacyItem from './LegacyItem.tsx'
import PostItem from './PostItem.tsx'
import { useCommunity } from './context.ts'

export default function FeedItem({ item, isNew }: { item: Item; isNew: boolean }) {
  const { highlight } = useCommunity()
  return (
    <Box component="article" id={postElementId(item.id)} tabIndex={-1} aria-labelledby={`byline-${item.id}`}
      data-type={item.type}
      sx={(theme) => ({
        border: 1, borderColor: 'divider', borderRadius: 1.5, p: 1.5, bgcolor: 'background.paper',
        scrollMarginTop: 80, '--highlight': theme.palette.sprout.soft,
        animation: highlight === item.id ? `${glow} 2400ms ease-out` : 'none',
      })}>
      {!isThread(item) ? <LegacyItem item={item} />
        : item.type === 'celebration' ? <CelebrationItem item={item} isNew={isNew} />
          : item.type === 'check_in_answer' ? <AnswerItem item={item} />
            : <PostItem item={item} />}
    </Box>
  )
}
