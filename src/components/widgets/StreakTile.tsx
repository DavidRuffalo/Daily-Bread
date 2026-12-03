// A streak, labelled with whose it is and the periods it counts.
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { useTheme } from '@mui/material/styles'
import type { Schedule } from '../../lib/api/types.ts'
import { streakUnit } from '../../lib/page/format.ts'
import Vine from '../viz/Vine.tsx'

type Props = {
  title: string
  schedule: Schedule
  current: number
  longest: number
  status: string
  open: boolean
  tone: 'sprout' | 'pending'
}

export default function StreakTile({ title, schedule, current, longest, status, open, tone }: Props) {
  const theme = useTheme()
  return (
    <Stack spacing={0.5}>
      <Typography component="h3" variant="subtitle2" sx={{ fontWeight: 700 }}>{title}</Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
        <Typography component="span" sx={{ fontSize: '2.25rem', fontWeight: 800, lineHeight: 1.1, color: `${tone}.main` }}>
          {current}
        </Typography>
        <Typography component="span">{streakUnit(schedule, current)} in a row</Typography>
      </Stack>
      <Vine leaves={current} pending={open} color={theme.palette[tone].main} />
      <Typography variant="body2">{status}</Typography>
      <Typography variant="body2" color="text.secondary">Longest: {longest} {streakUnit(schedule, longest)}</Typography>
    </Stack>
  )
}
