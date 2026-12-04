// Sparks thrown once from the middle of whatever was just reached. Decorative:
// the words beside it say the same.
import type { CSSProperties } from 'react'
import Box from '@mui/material/Box'
import { spark } from '../motion/animations.ts'

const sparks = Array.from({ length: 16 }, (_, index) => {
  const angle = (index / 16) * Math.PI * 2
  const reach = index % 2 ? 46 : 72
  return { x: Math.round(Math.cos(angle) * reach), y: Math.round(Math.sin(angle) * reach), index }
})

const colors = ['campaign.main', 'tally.main', 'checkoff.main', 'measure.main']

export default function Burst() {
  return (
    <Box aria-hidden="true" data-burst sx={{ position: 'absolute', left: '50%', top: '50%', pointerEvents: 'none' }}>
      {sparks.map(({ x, y, index }) => (
        <Box key={index} style={{ '--x': `${x}px`, '--y': `${y}px` } as CSSProperties} sx={{
          position: 'absolute', width: 8, height: 8, ml: '-4px', mt: '-4px', opacity: 0,
          borderRadius: index % 3 ? '50%' : '2px', bgcolor: colors[index % colors.length],
          animation: `${spark} 900ms ease-out ${index % 4 * 40}ms`,
        }} />
      ))}
    </Box>
  )
}
