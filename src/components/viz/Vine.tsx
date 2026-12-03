// A streak as a vine: one leaf for each period kept up. A bud marks a period
// still open. Decorative; the number beside it says the same.
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import { drawStem, unfurl } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'

const most = 12
const width = 240

export default function Vine({ leaves, pending, color }: { leaves: number; pending: boolean; color: string }) {
  const theme = useTheme()
  const before = useInitial(leaves)
  const shown = Math.min(leaves, most)
  const slots = Math.max(shown + (pending ? 1 : 0), 6)
  const place = (index: number) => {
    const x = 14 + (index * (width - 28)) / Math.max(slots - 1, 1)
    return { x, y: 30 + Math.sin((x / width) * Math.PI * 3) * 7, up: index % 2 === 0 }
  }
  const stem = Array.from({ length: 25 }, (_, step) => {
    const x = (step * width) / 24
    return `${step ? 'L' : 'M'}${x.toFixed(1)} ${(30 + Math.sin((x / width) * Math.PI * 3) * 7).toFixed(1)}`
  }).join(' ')

  return (
    <Box component="svg" viewBox={`0 0 ${width} 60`} aria-hidden="true" focusable="false"
      data-leaves={shown} sx={{ width: '100%', maxWidth: 320, height: 'auto', display: 'block' }}>
      <path d={stem} fill="none" stroke={theme.palette.soil.main} strokeWidth="2.5" strokeLinecap="round"
        pathLength={1} />
      {Array.from({ length: shown }, (_, index) => {
        const { x, y, up } = place(index)
        // Only a leaf earned while watching unfurls.
        const fresh = leaves > before && index >= Math.min(before, most - 1)
        return (
          <g key={index} transform={`translate(${x} ${y}) ${up ? '' : 'scale(1 -1)'}`}>
            <Box component="path" d="M0 0 C-11 -3 -12 -17 -2 -22 C8 -16 10 -5 0 0 Z" fill={color}
              sx={fresh ? { transformOrigin: '0 0', animation: `${unfurl} ${theme.motion.grow}ms ease-out both` } : undefined} />
          </g>
        )
      })}
      {pending && (() => {
        const { x, y, up } = place(shown)
        return <circle cx={x} cy={y + (up ? -8 : 8)} r="5" fill="none" stroke={color} strokeWidth="2" strokeDasharray="3 3" />
      })()}
      {leaves > before && (
        <Box component="path" d={stem} fill="none" stroke={color} strokeWidth="1.5" pathLength={1} strokeDasharray="1"
          sx={{ animation: `${drawStem} ${theme.motion.grow}ms ease-out both` }} />
      )}
    </Box>
  )
}
