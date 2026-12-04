// A personal total as seeds kept in a jar. The jar holds up to 35; beyond that
// it reads as full and the number carries the rest.
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import { drop } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'

const perRow = 5
const most = 35

export default function SeedJar({ total }: { total: number }) {
  const theme = useTheme()
  const { soil, harvest } = theme.palette
  const before = useInitial(total)
  const shown = Math.min(total, most)

  return (
    <Box component="svg" viewBox="0 0 80 96" aria-hidden="true" focusable="false" data-seeds={shown}
      sx={{ width: 72, height: 86, display: 'block', flexShrink: 0 }}>
      <rect x="20" y="3" width="40" height="9" rx="3" fill={soil.main} />
      <path d="M22 12 C22 19 9 20 9 32 V82 C9 89 14 93 21 93 H59 C66 93 71 89 71 82 V32 C71 20 58 19 58 12 Z"
        fill="#ffffff" stroke={soil.main} strokeWidth="2.5" />
      {Array.from({ length: shown }, (_, index) => {
        const row = Math.floor(index / perRow)
        const x = 18 + (index % perRow) * 11 + (row % 2) * 2
        const y = 85 - row * 8.5
        const fresh = total > before && index >= Math.min(before, most - 1)
        return (
          <Box key={index} component="g"
            sx={fresh ? { animation: `${drop} ${theme.motion.grow}ms ease-in both` } : undefined}>
            <ellipse cx={x} cy={y} rx="4.8" ry="3.4" fill={harvest.main} transform={`rotate(${(index * 47) % 70 - 35} ${x} ${y})`} />
          </Box>
        )
      })}
      <path d="M16 36 V76" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
    </Box>
  )
}
