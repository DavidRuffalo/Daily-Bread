// A goal streak as linked rings, one per period kept, with the open period
// waiting as a dashed link.
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import type { GoalAccent } from '../../lib/page/goals.ts'
import { pop } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'

const room = 6

export default function StreakChain({ links, open, color }: { links: number; open: boolean; color: GoalAccent }) {
  const theme = useTheme()
  const { main } = theme.palette[color]
  const before = useInitial(links)
  const drawn = Math.min(links, open ? room - 1 : room)
  const slots = drawn + (open ? 1 : 0)
  return (
    <svg viewBox="0 0 156 32" width="100%" height="32" aria-hidden="true" focusable="false"
      preserveAspectRatio="xMinYMid meet" style={{ maxWidth: 200, display: 'block' }}>
      {slots === 0 && <rect x="2" y="7" width="34" height="18" rx="9" fill="none" stroke={theme.palette.neutral.main} strokeWidth="3" strokeDasharray="4 4" />}
      {Array.from({ length: slots }, (_, index) => {
        const waiting = index >= drawn
        const newest = index === drawn - 1 && links > before
        return (
          <Box component="rect" key={index} x={2 + index * 24} y={index % 2 ? 9 : 5} width="34" height="18" rx="9"
            fill="none" stroke={main} strokeWidth={waiting ? 2.5 : 5} strokeDasharray={waiting ? '4 4' : undefined}
            sx={newest ? { transformBox: 'fill-box', transformOrigin: 'center', animation: `${pop} 700ms ease-out` } : undefined} />
        )
      })}
    </svg>
  )
}
