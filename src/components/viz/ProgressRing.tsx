// A ring that fills to at most one turn. With nothing to compare against it is
// left open and says so, rather than showing zero.
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import { percent } from '../../lib/page/chart.ts'
import type { GoalAccent } from '../../lib/page/goals.ts'

export default function ProgressRing({ ratio, color, label }: { ratio: number | null; color: GoalAccent; label: string }) {
  const theme = useTheme()
  const { main, soft } = theme.palette[color]
  const radius = 52
  const round = 2 * Math.PI * radius
  return (
    <svg role="img" aria-label={label} width="136" height="136" viewBox="0 0 136 136" style={{ display: 'block', flexShrink: 0 }}>
      <circle cx="68" cy="68" r={radius} fill="none" stroke={ratio === null ? theme.palette.neutral.main : soft}
        strokeWidth={ratio === null ? 3 : 14} strokeDasharray={ratio === null ? '5 7' : undefined} />
      {ratio !== null && ratio > 0 && (
        <Box component="circle" cx="68" cy="68" r={radius} fill="none" stroke={main} strokeWidth="14" strokeLinecap="round"
          strokeDasharray={round} strokeDashoffset={round * (1 - Math.min(1, ratio))} transform="rotate(-90 68 68)"
          sx={{ transition: theme.transitions.create('stroke-dashoffset', { duration: theme.motion.celebrate }) }} />
      )}
      <text x="68" y="68" textAnchor="middle" dominantBaseline="central" fontSize="28" fontWeight="800" fill={theme.palette.text.primary}>
        {ratio === null ? '–' : `${percent(ratio)}%`}
      </text>
    </svg>
  )
}
