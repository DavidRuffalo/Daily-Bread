// The group's total as a shared harvest basket: more sheaves as it fills.
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import { rise } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'

const most = 7

// One sheaf for the first check-in, then more slowly, so a large group's
// basket keeps filling for a long time.
function stalksFor(total: number): number {
  return total <= 0 ? 0 : Math.min(most, Math.ceil(Math.sqrt(total) / 1.5))
}

export default function Basket({ total }: { total: number }) {
  const theme = useTheme()
  const { soil, harvest } = theme.palette
  const stalks = stalksFor(total)
  const before = useInitial(total)

  return (
    <Box component="svg" viewBox="0 0 120 96" aria-hidden="true" focusable="false" data-stalks={stalks}
      sx={{ width: 108, height: 86, display: 'block', flexShrink: 0 }}>
      {Array.from({ length: stalks }, (_, index) => {
        // Spread outwards from the middle: centre, left, right, and so on.
        const offset = Math.ceil(index / 2) * (index % 2 ? -1 : 1)
        const lean = offset * 15
        return (
          <g key={index} transform={`rotate(${lean} 60 74)`}>
            <Box component="g" sx={total > before && index === stalks - 1
              ? { animation: `${rise} ${theme.motion.grow}ms ease-out both` } : undefined}>
              <path d="M60 74 V20" stroke={harvest.main} strokeWidth="1.8" />
              {[14, 22, 30].map((y) => (
                <g key={y}>
                  <ellipse cx="56" cy={y + 3} rx="2.1" ry="4.8" fill={harvest.main} transform={`rotate(-32 56 ${y + 3})`} />
                  <ellipse cx="64" cy={y + 3} rx="2.1" ry="4.8" fill={harvest.main} transform={`rotate(32 64 ${y + 3})`} />
                </g>
              ))}
              <ellipse cx="60" cy="12" rx="2.1" ry="5.5" fill={harvest.main} />
            </Box>
          </g>
        )
      })}
      <path d="M18 58 H102 L92 90 C91 93 89 94 86 94 H34 C31 94 29 93 28 90 Z" fill={soil.main} />
      <path d="M22 68 H98 M26 80 H94 M42 58 L46 94 M60 58 V94 M78 58 L74 94" stroke={soil.soft} strokeWidth="2" opacity="0.55" />
      <rect x="14" y="53" width="92" height="9" rx="4.5" fill={soil.main} />
    </Box>
  )
}
