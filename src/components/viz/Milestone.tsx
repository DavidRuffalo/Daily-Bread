// The required progress toward a shared target: a track with quarter marks and a
// flag at the end. The total keeps counting past the flag.
import Flag from '@mui/icons-material/Flag'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { percent, share } from '../../lib/page/chart.ts'
import { formatNumber, totalOf, type GoalAccent } from '../../lib/page/goals.ts'
import { stamp } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'
import Burst from './Burst.tsx'
import { useCountUp } from './useCountUp.ts'

type Props = {
  total: number
  target: number
  unit: string | null
  achieved: boolean
  closed: boolean
  // What this track measures: "Together this week".
  title: string
  // When or how it was reached or ended.
  note?: string | null
  color: GoalAccent
}

export default function Milestone({ total, target, unit, achieved, closed, title, note, color }: Props) {
  const wasAchieved = useInitial(achieved)
  const reachedNow = achieved && !wasAchieved
  const shown = useCountUp(total, 900)
  const ratio = share(total, target)
  const extra = Math.round((total - target) * 10_000) / 10_000

  return (
    <Stack spacing={1} data-milestone data-achieved={achieved || undefined} sx={{
      position: 'relative', bgcolor: closed ? 'neutral.soft' : `${color}.soft`, borderRadius: 1, p: 2,
    }}>
      <Stack direction="row" useFlexGap spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="overline" sx={{ fontWeight: 800, lineHeight: 1.6 }}>{title}</Typography>
        {achieved && (
          <Chip size="small" color={color} icon={<Flag />} label="Reached"
            sx={{ animation: reachedNow ? `${stamp} 500ms ease-out 500ms both` : 'none' }} />
        )}
        {closed && !achieved && <Chip size="small" variant="outlined" label="Ended" />}
      </Stack>
      <Stack direction="row" useFlexGap spacing={1} sx={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
        <Typography component="span" data-figure sx={{ fontSize: '2.25rem', fontWeight: 800, lineHeight: 1, color: `${color}.main` }}>
          {formatNumber(shown)}
        </Typography>
        <Typography component="span" sx={{ fontWeight: 600 }}>of {totalOf(target, unit)}</Typography>
        <Typography component="span" sx={{ ml: 'auto', fontWeight: 800 }}>{percent(ratio)}%</Typography>
      </Stack>
      <Box role="img" aria-label={`${formatNumber(total)} of ${totalOf(target, unit)}, ${percent(ratio)} percent`}
        sx={{ position: 'relative', height: 28, display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box sx={{ position: 'relative', flex: 1, height: 16, borderRadius: '8px', bgcolor: 'background.paper', overflow: 'hidden', border: 1, borderColor: `${color}.main` }}>
          <Box sx={(theme) => ({
            position: 'absolute', inset: 0, transformOrigin: 'left', transform: `scaleX(${Math.min(1, ratio)})`,
            bgcolor: closed && !achieved ? 'neutral.main' : `${color}.main`,
            transition: theme.transitions.create('transform', { duration: theme.motion.celebrate }),
          })} />
          {[0.25, 0.5, 0.75].map((mark) => (
            <Box key={mark} sx={{ position: 'absolute', top: 0, bottom: 0, left: `${mark * 100}%`, width: 2, bgcolor: 'background.paper', opacity: 0.8 }} />
          ))}
        </Box>
        <Box sx={{ position: 'relative', display: 'grid', placeItems: 'center' }}>
          <Flag sx={{ color: achieved ? `${color}.main` : 'neutral.main', fontSize: 28 }} />
          {reachedNow && <Burst />}
        </Box>
      </Box>
      {extra > 0 && <Typography variant="body2" sx={{ fontWeight: 700 }}>{totalOf(extra, unit)} beyond the target</Typography>}
      {note && <Typography variant="body2">{note}</Typography>}
    </Stack>
  )
}
