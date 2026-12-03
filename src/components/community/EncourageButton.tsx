// A toggle that says "I see you". It earns no check-in credit.
import { useState } from 'react'
import VolunteerActivism from '@mui/icons-material/VolunteerActivism'
import VolunteerActivismOutlined from '@mui/icons-material/VolunteerActivismOutlined'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import type { PostView } from '../../lib/api/types.ts'
import { useActions } from '../group/actions.ts'
import { pop } from '../motion/animations.ts'

export default function EncourageButton({ post }: { post: PostView }) {
  const { react } = useActions()
  const { count, mine } = post.reactions.encourage
  // Counts presses made here, so only those pop.
  const [pressed, setPressed] = useState(0)
  const [error, setError] = useState('')
  const Icon = mine ? VolunteerActivism : VolunteerActivismOutlined

  async function toggle() {
    setError('')
    if (!mine) setPressed((n) => n + 1)
    const failure = await react(post.id, !mine)
    if (failure) setError('That encouragement was not saved. Try again.')
  }

  return (
    <>
      <Button size="small" color={mine ? 'secondary' : 'inherit'} aria-pressed={mine} onClick={toggle}
        aria-label={`Encourage, ${count}`} sx={{ minHeight: 44, minWidth: 44 }}
        startIcon={(
          <Box key={pressed} component="span" sx={{
            display: 'inline-flex',
            animation: mine && pressed ? `${pop} 350ms ease-out` : 'none',
          }}>
            <Icon fontSize="small" />
          </Box>
        )}>
        Encourage{count > 0 && ` · ${count}`}
      </Button>
      {error && <Typography variant="caption" color="error" role="alert">{error}</Typography>}
    </>
  )
}
