// Who wrote something and when, in the group's time zone.
import type { ReactNode } from 'react'
import Avatar from '@mui/material/Avatar'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { Instant } from '../../lib/api/types.ts'
import { dayLabel, displayName, formatDateTime, formatTime, initials, localDateOf } from '../../lib/page/format.ts'
import { useCommunity } from './context.ts'

type Props = {
  id: string
  author: string | null
  isYou: boolean
  createdAt: Instant
  // Show the day as well, where no date heading says it.
  withDay?: boolean
  small?: boolean
  label?: ReactNode
  // A control in the corner.
  action?: ReactNode
}

export default function Byline({ id, author, isYou, createdAt, withDay, small, label, action }: Props) {
  const { zone, today } = useCommunity()
  const day = withDay ? `${dayLabel(localDateOf(createdAt, zone), today)}, ` : ''
  const size = small ? 28 : 36
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
      <Avatar aria-hidden="true" sx={{ width: size, height: size, fontSize: small ? 11 : 13, bgcolor: isYou ? 'sprout.main' : 'soil.main' }}>
        {initials(author)}
      </Avatar>
      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
        <Typography component="h4" id={id} variant="body2" sx={{ fontWeight: 700 }}>
          {displayName(author)}{isYou && ' (you)'}
          <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}>
            {' · '}
            <time dateTime={createdAt} title={formatDateTime(createdAt, zone)}>{day}{formatTime(createdAt, zone)}</time>
          </Box>
        </Typography>
        {label}
      </Box>
      {action}
    </Stack>
  )
}
