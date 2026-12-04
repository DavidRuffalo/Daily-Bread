// The seed that opens into a sprout when someone checks in. Decorative: the
// words beside it always state the same thing.
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import { drawStem, openLeft, openRight, seedWiggle, splitLeft, splitRight, unfurl } from '../motion/animations.ts'

type Props = {
  stage: 'seed' | 'sprout' | 'dormant'
  // Play the growth, for a change that happened while on screen.
  grow?: boolean
  // The request is on its way.
  waiting?: boolean
  size?: number
}

export default function SeedSprout({ stage, grow = false, waiting = false, size = 96 }: Props) {
  const theme = useTheme()
  const { soil, sprout, harvest, neutral } = theme.palette
  const { celebrate, grow: growTime } = theme.motion
  const grown = stage === 'sprout'
  const dormant = stage === 'dormant'

  // Each part starts after the one it grows from; `both` holds it hidden until then.
  const after = (name: unknown, duration: number, delay: number) =>
    grow ? `${String(name)} ${duration}ms ease-out ${delay}ms both` : 'none'
  const half = (side: 'left' | 'right') => ({
    transformOrigin: '60px 94px',
    transform: grown ? (side === 'left' ? openLeft : openRight) : 'none',
    ...(grow && { animation: `${side === 'left' ? splitLeft : splitRight} ${growTime / 2}ms ease-in both` }),
  })

  return (
    <Box component="svg" viewBox="0 0 120 120" aria-hidden="true" focusable="false"
      data-stage={stage} data-grew={grow || undefined}
      sx={{ width: size, height: size, display: 'block', opacity: dormant ? 0.5 : 1, flexShrink: 0 }}>
      <path d="M12 104 C26 84 44 90 60 90 S94 84 108 104 Z" fill={dormant ? neutral.soft : soil.soft}
        stroke={dormant ? neutral.main : soil.main} strokeWidth="2" strokeDasharray={dormant ? '4 4' : undefined} />
      {grown && (
        <>
          <path d="M60 92 C60 76 57 62 60 46" fill="none" stroke={sprout.main} strokeWidth="5" strokeLinecap="round"
            pathLength={1} strokeDasharray="1" style={{ animation: after(drawStem, growTime, 180) }} />
          <Box component="path" d="M59 58 C42 62 26 52 25 34 C44 32 57 41 59 58 Z" fill={sprout.main}
            sx={{ transformOrigin: '59px 58px', animation: after(unfurl, celebrate - 400, 420) }} />
          <Box component="path" d="M60 48 C64 30 79 20 97 22 C95 41 80 51 60 48 Z" fill={sprout.main} opacity={0.85}
            sx={{ transformOrigin: '60px 48px', animation: after(unfurl, celebrate - 400, 500) }} />
        </>
      )}
      <Box component="g" sx={waiting ? { transformOrigin: '60px 94px', animation: `${seedWiggle} 700ms ease-in-out 2` } : undefined}>
        <Box component="path" d="M60 52 C44 60 36 80 46 90 C51 95 60 96 60 96 Z"
          fill={dormant ? neutral.main : harvest.main} sx={half('left')} />
        <Box component="path" d="M60 52 C76 60 84 80 74 90 C69 95 60 96 60 96 Z"
          fill={dormant ? neutral.main : harvest.main} opacity={0.82} sx={half('right')} />
      </Box>
    </Box>
  )
}
