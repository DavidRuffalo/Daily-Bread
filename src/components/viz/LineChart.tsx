// Readings over time against the target. Gaps between readings keep their
// length; nothing is filled in for days without one.
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Tooltip from '@mui/material/Tooltip'
import { useTheme } from '@mui/material/styles'
import type { LocalDate } from '../../lib/api/types.ts'
import { fraction, paddedDomain, timePositions } from '../../lib/page/chart.ts'
import { count, formatDate } from '../../lib/page/format.ts'
import { formatNumber, quantity, type GoalAccent } from '../../lib/page/goals.ts'
import { drawStem, pop } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'
import DataTable from './DataTable.tsx'
import { markProps } from './markProps.ts'
import { useWidth } from './useWidth.ts'

type Props = {
  entries: { local_date: LocalDate; occurred_at: string; value: number }[]
  target: number
  baseline: number | null
  unit: string | null
  color: GoalAccent
}

const day = (date: LocalDate) => formatDate(date, { month: 'short', day: 'numeric' })

export default function LineChart({ entries, target, baseline, unit, color }: Props) {
  const theme = useTheme()
  const { main, soft } = theme.palette[color]
  const [ref, width] = useWidth()
  const initial = useInitial(entries.length)
  if (!entries.length) return <Box sx={{ typography: 'body2' }}>Record a value to start the line.</Box>

  const height = 190
  const left = 8
  const right = 8
  const top = 18
  const bottom = 22
  const domain = paddedDomain([...entries.map((entry) => entry.value), target])
  const x = timePositions(entries.map((entry) => entry.occurred_at))
    .map((position) => left + 6 + position * (width - left - right - 12))
  const at = (value: number) => top + (1 - fraction(value, domain)) * (height - top - bottom)
  const points = entries.map((entry, index) => [x[index], at(entry.value)] as const)
  const first = entries[0]
  const last = entries[entries.length - 1]
  const summary = `${count(entries.length, 'reading')} from ${quantity(first.value, unit)} on ${day(first.local_date)} `
    + `to ${quantity(last.value, unit)} on ${day(last.local_date)}. Target ${quantity(target, unit)}.`
  const grew = entries.length > initial
  const targetY = at(target)

  return (
    <Stack spacing={1}>
      <Box ref={ref} sx={{ width: '100%' }}>
        <svg role="img" aria-label={summary} width={width} height={height} style={{ display: 'block' }}>
          <line x1={left} x2={width - right} y1={height - bottom} y2={height - bottom} stroke={theme.palette.divider} />
          <line x1={left} x2={width - right} y1={targetY} y2={targetY} stroke={theme.palette.text.secondary} strokeWidth="1.5" strokeDasharray="6 5" />
          {points.length > 1 && (
            <>
              <path d={`M${points[0][0]},${height - bottom} L${points.map((point) => point.join(',')).join(' L')} L${points[points.length - 1][0]},${height - bottom} Z`}
                fill={soft} opacity={0.7} />
              <Box component="polyline" key={entries.length} points={points.map((point) => point.join(',')).join(' ')}
                pathLength={1} fill="none" stroke={main} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"
                sx={grew ? { strokeDasharray: 1, animation: `${drawStem} 900ms ease-out` } : undefined} />
            </>
          )}
          {points.map(([px, py], index) => {
            const entry = entries[index]
            const newest = index === entries.length - 1
            return (
              <Tooltip key={entry.occurred_at + index} title={`${day(entry.local_date)}: ${quantity(entry.value, unit)}`}>
                <g {...markProps}>
                  <circle cx={px} cy={py} r={12} fill="transparent" />
                  <Box component="circle" cx={px} cy={py} r={newest ? 6 : 4} fill={newest ? main : theme.palette.background.paper}
                    stroke={main} strokeWidth="2"
                    sx={newest && grew ? { transformBox: 'fill-box', transformOrigin: 'center', animation: `${pop} 600ms ease-out 700ms both` } : undefined} />
                </g>
              </Tooltip>
            )
          })}
          {/* Over the line and area, with a halo so it stays legible where they cross. */}
          <text x={left} y={targetY - 5} fontSize="12" fontWeight="700" fill={theme.palette.text.secondary}
            stroke={theme.palette.background.paper} strokeWidth="4" paintOrder="stroke">Target {formatNumber(target)}</text>
          {/* The newest reading is named on the chart; the rest on hover or in the table. */}
          <text x={Math.min(points[points.length - 1][0], width - right)} textAnchor="end"
            y={Math.abs(points[points.length - 1][1] - targetY) < 20 ? points[points.length - 1][1] + 20 : points[points.length - 1][1] - 11}
            fontSize="13" fontWeight="800" fill={theme.palette.text.primary}>{formatNumber(last.value)}</text>
          <text x={left} y={height - 6} fontSize="11" fill={theme.palette.text.secondary}>{day(first.local_date)}</text>
          {entries.length > 1 && (
            <text x={width - right} y={height - 6} fontSize="11" textAnchor="end" fill={theme.palette.text.secondary}>{day(last.local_date)}</text>
          )}
        </svg>
      </Box>
      <Box sx={{ typography: 'body2' }}>
        {baseline === null ? summary : `Started at ${quantity(baseline, unit)}; latest ${quantity(last.value, unit)}.`}
      </Box>
      <DataTable caption="Readings" columns={['Date', unit ?? 'Value']}
        rows={[...entries].reverse().map((entry) => [day(entry.local_date), formatNumber(entry.value)])} />
    </Stack>
  )
}
