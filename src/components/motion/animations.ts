// Growth animations. Each plays once, takes under a second, moves only
// transform, opacity, and stroke, and never replays on reload. The global
// reduced-motion rule in theme.ts collapses all of them.
import { keyframes } from '@emotion/react'

export const drawStem = keyframes`
  from { stroke-dashoffset: 1; }
  to { stroke-dashoffset: 0; }
`

export const unfurl = keyframes`
  0% { transform: scale(0) rotate(-25deg); opacity: 0; }
  70% { transform: scale(1.12) rotate(4deg); opacity: 1; }
  100% { transform: scale(1) rotate(0deg); opacity: 1; }
`

// The two halves of an opened seed, left lying in the soil.
export const openLeft = 'translate(-6px, 3px) rotate(-38deg) scale(0.5)'
export const openRight = 'translate(6px, 3px) rotate(38deg) scale(0.5)'

export const splitLeft = keyframes`
  from { transform: none; }
  to { transform: ${openLeft}; }
`

export const splitRight = keyframes`
  from { transform: none; }
  to { transform: ${openRight}; }
`

export const seedWiggle = keyframes`
  0%, 100% { transform: rotate(0deg); }
  25% { transform: rotate(-9deg); }
  75% { transform: rotate(9deg); }
`

export const drop = keyframes`
  0% { transform: translateY(-34px); opacity: 0; }
  60% { opacity: 1; }
  80% { transform: translateY(2px); }
  100% { transform: translateY(0); opacity: 1; }
`

export const pop = keyframes`
  0% { transform: scale(1); }
  45% { transform: scale(1.45); }
  100% { transform: scale(1); }
`

export const rise = keyframes`
  from { transform: translateY(10px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
`

export const glow = keyframes`
  0%, 60% { background-color: var(--highlight); }
  100% { background-color: transparent; }
`

// The amount just added, drifting off the bar it went into.
export const floatUp = keyframes`
  0% { transform: translateY(8px); opacity: 0; }
  25% { transform: translateY(0); opacity: 1; }
  70% { opacity: 1; }
  100% { transform: translateY(-18px); opacity: 0; }
`

export const stamp = keyframes`
  0% { transform: scale(1.5); opacity: 0; }
  60% { transform: scale(0.94); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
`

// One ring leaving a finished action.
export const ripple = keyframes`
  from { transform: scale(1); opacity: 0.7; }
  to { transform: scale(1.45); opacity: 0; }
`

// A spark flying out from a reached target; --x and --y set where to.
export const spark = keyframes`
  0% { transform: translate(0, 0) scale(0.4); opacity: 1; }
  70% { opacity: 1; }
  100% { transform: translate(var(--x), var(--y)) scale(1); opacity: 0; }
`
