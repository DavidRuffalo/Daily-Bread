// How a shared total has grown, day by day, toward its target.
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Tooltip from '@mui/material/Tooltip'
import { useTheme } from '@mui/material/styles'
import type { LocalDate } from '../../lib/api/types.ts'
import { runningTotals } from '../../lib/page/chart.ts'
import { addDays, formatDate } from '../../lib/page/format.ts'
import { formatNumber, totalOf, type GoalAccent } from '../../lib/page/goals.ts'
import DataTable from './DataTable.tsx'
import { markProps } from './markProps.ts'
import { useWidth } from './useWidth.ts'

type Props = {
  daily: { local_date: LocalDate; amount: number }[]
  total: number
  target: number
  unit: string | null
  // The last date the window has reached.
  until: LocalDate
  color: GoalAccent
}

const day = (date: LocalDate) => formatDate(date, { month: 'short', day: 'numeric' })
const between = (a: LocalDate, b: LocalDate) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

export default function MilestoneChart({ daily, total, target, unit, until, color }: Props) {
  const theme = useTheme()
  const { main, soft } = theme.palette[color]
  const [ref, width] = useWidth()
  if (!daily.length) return <Box sx={{ typography: 'body2' }}>The first contribution starts the climb.</Box>

  const days = runningTotals(daily)
  const start = addDays(days[0].local_date, -1)
  const end = until > days[days.length - 1].local_date ? until : days[days.length - 1].local_date
  const span = Math.max(1, between(start, end))
  const height = 170
  const base = height - 22
  const most = Math.max(total, target) * 1.12
  const x = (date: LocalDate) => 6 + (between(start, date) / span) * (width - 12)
  const y = (value: number) => base - (value / most) * (base - 14)
  // The total holds until the next day that added to it.
  let path = `M${x(start)},${base}`
  let level = 0
  for (const entry of days) {
    path += ` L${x(entry.local_date)},${y(level)} L${x(entry.local_date)},${y(entry.total)}`
    level = entry.total
  }
  path += ` L${x(end)},${y(level)}`
  const summary = `${formatNumber(total)} of ${totalOf(target, unit)}, built up from ${day(days[0].local_date)} to ${day(end)}.`

  return (
    <Stack spacing={1}>
      <Box ref={ref} sx={{ width: '100%' }}>
        <svg role="img" aria-label={summary} width={width} height={height} style={{ display: 'block' }}>
          <line x1={0} x2={width} y1={base} y2={base} stroke={theme.palette.divider} />
          <path d={`${path} L${x(end)},${base} Z`} fill={soft} />
          <path d={path} fill="none" stroke={main} strokeWidth="2.5" strokeLinejoin="round" />
          <line x1={0} x2={width} y1={y(target)} y2={y(target)} stroke={theme.palette.text.secondary} strokeWidth="1.5" strokeDasharray="6 5" />
          <text x={4} y={y(target) - 5} fontSize="12" fontWeight="700" fill={theme.palette.text.secondary}>Target {formatNumber(target)}</text>
          {days.map((entry) => (
            <Tooltip key={entry.local_date} title={`${day(entry.local_date)}: +${formatNumber(entry.amount)}, ${formatNumber(entry.total)} in all`}>
              <g {...markProps}>
                <circle cx={x(entry.local_date)} cy={y(entry.total)} r={12} fill="transparent" />
                <circle cx={x(entry.local_date)} cy={y(entry.total)} r={4} fill={main} stroke={theme.palette.background.paper} strokeWidth="2" />
              </g>
            </Tooltip>
          ))}
          <text x={4} y={height - 6} fontSize="11" fill={theme.palette.text.secondary}>{day(days[0].local_date)}</text>
          <text x={width - 4} y={height - 6} fontSize="11" textAnchor="end" fill={theme.palette.text.secondary}>{day(end)}</text>
        </svg>
      </Box>
      <Box sx={{ typography: 'body2' }}>{summary}</Box>
      <DataTable caption="Daily contributions" columns={['Date', 'Added', 'Total']}
        rows={[...days].reverse().map((entry) => [day(entry.local_date), formatNumber(entry.amount), formatNumber(entry.total)])} />
    </Stack>
  )
}
