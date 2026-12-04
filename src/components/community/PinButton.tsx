// Owners keep one discussion at the top until midnight.
import { useState } from 'react'
import PushPin from '@mui/icons-material/PushPin'
import PushPinOutlined from '@mui/icons-material/PushPinOutlined'
import IconButton from '@mui/material/IconButton'
import Stack from '@mui/material/Stack'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { useActions } from '../group/actions.ts'
import { useAnnounce } from '../motion/announce.ts'
import { useCommunity } from './context.ts'

export default function PinButton({ postId }: { postId: string }) {
  const { pin, unpin } = useActions()
  const { canPin, pinnedPostId } = useCommunity()
  const announce = useAnnounce()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pinned = pinnedPostId === postId
  const label = pinned ? 'Unpin' : 'Pin for today'
  if (!canPin) return null

  async function toggle() {
    setSaving(true)
    setError('')
    const failure = pinned ? await unpin() : await pin(postId)
    setSaving(false)
    if (failure) setError(failure.message)
    else announce(pinned ? 'Unpinned.' : 'Pinned for today.')
  }

  return (
    <Stack sx={{ alignItems: 'flex-end', flexShrink: 0 }}>
      <Tooltip title={label}>
        <IconButton aria-label={label} disabled={saving} onClick={toggle} sx={{ width: 44, height: 44 }}>
          {pinned ? <PushPin fontSize="small" sx={{ color: 'harvest.main' }} /> : <PushPinOutlined fontSize="small" />}
        </IconButton>
      </Tooltip>
      {error && <Typography variant="caption" color="error" role="alert">{error}</Typography>}
    </Stack>
  )
}
