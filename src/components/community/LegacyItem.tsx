// A check-in from before the redesign. It stays readable and takes no actions.
import History from '@mui/icons-material/History'
import Chip from '@mui/material/Chip'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { LegacyCheckInItem } from '../../lib/api/types.ts'
import { formatDate, localDateOf } from '../../lib/page/format.ts'
import Byline from './Byline.tsx'

const statusLabels = { on_track: 'On track', needs_support: 'Need support' }

export default function LegacyItem({ item }: { item: LegacyCheckInItem }) {
  const week = item.weekly_period
    ? formatDate(localDateOf(item.weekly_period.opens_at, item.weekly_period.time_zone),
      { month: 'short', day: 'numeric', year: 'numeric' })
    : null
  return (
    <Stack spacing={1}>
      <Byline id={`byline-${item.id}`} author={item.author_name} isYou={item.author_is_you} createdAt={item.created_at}
        label={(
          <Typography variant="caption" color="text.secondary" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontWeight: 700 }}>
            <History sx={{ fontSize: 14 }} />
            Earlier check-in{week && ` · week of ${week}`}
          </Typography>
        )} />
      <Chip size="small" variant="outlined" label={statusLabels[item.status]} sx={{ alignSelf: 'flex-start' }} />
      <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap' }}>Question: {item.prompt}</Typography>
      <Typography sx={{ whiteSpace: 'pre-wrap' }}>{item.body}</Typography>
    </Stack>
  )
}
