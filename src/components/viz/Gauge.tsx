// How far a measurement has travelled from where it started to its target.
// Moving away again moves the marker back; the figures keep the real values.
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { percent } from '../../lib/page/chart.ts'
import { quantity } from '../../lib/page/goals.ts'

type Props = { ratio: number; baseline: number; target: number; unit: string | null }

export default function Gauge({ ratio, baseline, target, unit }: Props) {
  const at = `${Math.min(1, Math.max(0, ratio)) * 100}%`
  return (
    <Stack spacing={0.5}>
      <Box role="img" aria-label={`${percent(ratio)}% of the way from ${quantity(baseline, unit)} to ${quantity(target, unit)}`}
        sx={{ position: 'relative', height: 28, mx: '11px' }}>
        <Box sx={{ position: 'absolute', left: 0, right: 0, top: 11, height: 6, borderRadius: 3, bgcolor: 'measure.soft', border: 1, borderColor: 'measure.main' }} />
        <Box sx={(theme) => ({
          position: 'absolute', left: 0, top: 11, height: 6, borderRadius: 3, bgcolor: 'measure.main', width: at,
          transition: theme.transitions.create('width', { duration: theme.motion.celebrate }),
        })} />
        <Box sx={(theme) => ({
          position: 'absolute', top: 3, left: at, width: 22, height: 22, ml: '-11px', borderRadius: '50%',
          bgcolor: 'background.paper', border: 5, borderColor: 'measure.main',
          transition: theme.transitions.create('left', { duration: theme.motion.celebrate }),
        })} />
      </Box>
      <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
        <Typography variant="caption">Started at {quantity(baseline, unit)}</Typography>
        <Typography variant="caption" sx={{ fontWeight: 700 }}>{percent(ratio)}%</Typography>
        <Typography variant="caption" sx={{ textAlign: 'right' }}>Target {quantity(target, unit)}</Typography>
      </Stack>
    </Stack>
  )
}
