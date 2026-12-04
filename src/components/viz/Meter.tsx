// Progress toward one amount. Small whole targets are drawn as one block each,
// so a count can be read off; work beyond the target keeps its own striped end.
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import { formatNumber, type GoalAccent } from '../../lib/page/goals.ts'
import { floatUp } from '../motion/animations.ts'
import { useGain } from './useGain.ts'

type Props = {
  value: number
  target: number
  color: GoalAccent
  // Read in place of the picture.
  label: string
}

const most = 20

export default function Meter({ value, target, color, label }: Props) {
  const theme = useTheme()
  const { main, soft } = theme.palette[color]
  const gain = useGain(value)
  const segmented = Number.isInteger(target) && target >= 1 && target <= most
  const count = segmented ? target : 1
  const unit = segmented ? 1 : target
  const extra = Math.max(0, value - target)
  const move = theme.transitions.create('transform', { duration: theme.motion.grow })

  return (
    <Box sx={{ position: 'relative' }}>
      <Box role="img" aria-label={label} sx={{ display: 'flex', gap: '3px', alignItems: 'stretch', height: 22 }}>
        {Array.from({ length: count }, (_, index) => {
          const filled = unit > 0 ? Math.min(1, Math.max(0, (value - index * unit) / unit)) : 0
          return (
            <Box key={index} data-filled={filled || undefined} sx={{
              flex: '1 1 0', minWidth: 0, bgcolor: soft, overflow: 'hidden', borderRadius: '4px',
              border: 1, borderColor: `${color}.main`,
            }}>
              <Box sx={{ height: '100%', bgcolor: main, transformOrigin: 'left', transform: `scaleX(${filled})`, transition: move }} />
            </Box>
          )
        })}
        {extra > 0 && (
          <Box data-extra sx={{
            flex: '0 0 auto', width: 34, borderRadius: '4px', border: 1, borderColor: `${color}.main`,
            backgroundImage: `repeating-linear-gradient(135deg, ${main} 0 4px, ${soft} 4px 8px)`,
          }} />
        )}
      </Box>
      {gain.amount > 0 && (
        <Box key={gain.turn} aria-hidden="true" sx={{
          position: 'absolute', right: 0, bottom: '100%', mb: 0.5, px: 1, borderRadius: 1, bgcolor: main,
          color: `${color}.contrastText`, fontWeight: 800, pointerEvents: 'none', opacity: 0,
          animation: `${floatUp} 1000ms ease-out`,
        }}>
          +{formatNumber(gain.amount)}
        </Box>
      )}
    </Box>
  )
}
