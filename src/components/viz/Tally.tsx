// Completions counted the way people count by hand: strokes in fives.
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import type { GoalAccent } from '../../lib/page/goals.ts'
import { drawStem } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'

const most = 30

export default function Tally({ total, color }: { total: number; color: GoalAccent }) {
  const theme = useTheme()
  const { main } = theme.palette[color]
  const before = useInitial(total)
  const drawn = Math.min(Math.floor(total), most)
  const groups = Math.max(1, Math.ceil(drawn / 5))
  return (
    <svg viewBox={`0 0 ${groups * 40} 36`} height="36" aria-hidden="true" focusable="false"
      style={{ maxWidth: '100%', display: 'block' }}>
      {drawn === 0 && <path d="M8 6 V30" stroke={theme.palette.neutral.main} strokeWidth="3" strokeDasharray="3 4" strokeLinecap="round" />}
      {Array.from({ length: drawn }, (_, index) => {
        const group = Math.floor(index / 5)
        const place = index % 5
        const d = place === 4 ? `M${group * 40 + 2} 26 L${group * 40 + 32} 10` : `M${group * 40 + 7 + place * 7} 6 V30`
        return (
          <Box component="path" key={index} d={d} pathLength={1} stroke={main} strokeWidth="3.5" strokeLinecap="round"
            sx={index >= before ? { strokeDasharray: 1, animation: `${drawStem} 500ms ease-out both` } : undefined} />
        )
      })}
    </svg>
  )
}
