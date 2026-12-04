// Replies to one post, a single level deep, with the actions on the post.
import { useState } from 'react'
import ReplyIcon from '@mui/icons-material/Reply'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { PostView } from '../../lib/api/types.ts'
import { draftKey, readDraft } from '../../lib/page/drafts.ts'
import { displayName } from '../../lib/page/format.ts'
import { postElementId, useActions } from '../group/actions.ts'
import Byline from './Byline.tsx'
import EncourageButton from './EncourageButton.tsx'
import PostField from './PostField.tsx'

type Props = {
  post: PostView
  replies: PostView[]
  alwaysOpen?: boolean
  subject: string
}

export default function ReplyThread({ post, replies, alwaysOpen, subject }: Props) {
  const { storage, userId, groupId } = useActions()
  // A reply left unfinished is waiting when the page comes back.
  const [kept] = useState(() => readDraft(storage, draftKey(userId, groupId, `reply:${post.id}`)).text !== '')
  const [asked, setAsked] = useState(false)
  const open = alwaysOpen || asked || kept

  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={0.5} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <EncourageButton post={post} />
        {!alwaysOpen && (
          <Button size="small" color="inherit" startIcon={<ReplyIcon fontSize="small" />} aria-expanded={open}
            onClick={() => setAsked(true)} sx={{ minHeight: 44 }}>
            Reply{replies.length > 0 && ` · ${replies.length}`}
          </Button>
        )}
      </Stack>
      {(replies.length > 0 || open) && (
        <Stack spacing={1.5} sx={{ borderLeft: 3, borderColor: 'divider', pl: 1.5, ml: { xs: 0.5, sm: 2 } }}>
          {replies.map((reply) => (
            <Box component="article" key={reply.id} id={postElementId(reply.id)} tabIndex={-1}
              aria-labelledby={`byline-${reply.id}`}>
              <Byline id={`byline-${reply.id}`} small withDay author={reply.author_name}
                isYou={reply.author_is_you} createdAt={reply.created_at} />
              <Typography sx={{ whiteSpace: 'pre-wrap', mt: 0.5 }}>{reply.body}</Typography>
              <EncourageButton post={reply} />
            </Box>
          ))}
          {open && (
            <PostField parentId={post.id} submit="Send reply" autoFocus={asked}
              label={subject === 'discussion' ? 'Reply to today’s discussion'
                : `Reply to ${post.author_name === null ? subject : displayName(post.author_name)}`} />
          )}
        </Stack>
      )}
    </Stack>
  )
}
