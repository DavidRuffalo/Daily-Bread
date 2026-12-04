// The last twelve periods against the target each one had. Reached periods are
// solid, others outlined, and the open one dashed.
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Tooltip from '@mui/material/Tooltip'
import { useTheme } from '@mui/material/styles'
import type { GoalWidgets, LocalDate } from '../../lib/api/types.ts'
import { formatDate } from '../../lib/page/format.ts'
import { formatNumber, quantity, type GoalAccent } from '../../lib/page/goals.ts'
import DataTable from './DataTable.tsx'
import { markProps } from './markProps.ts'
import { useWidth } from './useWidth.ts'

type Period = NonNullable<GoalWidgets['progress_history_personal']>['periods'][number]
type Props = { periods: Period[]; unit: string | null; open: LocalDate | null; color: GoalAccent }

const day = (date: LocalDate) => formatDate(date, { month: 'short', day: 'numeric' })

export default function PeriodBars({ periods, unit, open, color }: Props) {
  const theme = useTheme()
  const { main, soft } = theme.palette[color]
  const [ref, width] = useWidth()
  if (!periods.length) return <Box sx={{ typography: 'body2' }}>Your first period appears here.</Box>

  const height = 150
  const base = height - 20
  const most = Math.max(...periods.flatMap((period) => [period.actual ?? 0, period.target]), 1)
  const slot = Math.min(56, width / periods.length)
  const bar = Math.max(8, slot - 8)
  const tall = (value: number) => Math.max(0, value / most) * (base - 18)
  const result = (period: Period) => period.met ? 'Reached' : period.period_date === open ? 'Still open'
    : period.actual === null ? 'No record' : 'Not reached'
  const value = (period: Period) => period.actual === null ? 'no record' : quantity(period.actual, unit)
  const reached = periods.filter((period) => period.met).length
  const summary = `Reached in ${reached} of the last ${periods.length === 1 ? 'period' : `${periods.length} periods`}.`

  return (
    <Stack spacing={1}>
      <Box ref={ref} sx={{ width: '100%' }}>
        <svg role="img" aria-label={summary} width={width} height={height} style={{ display: 'block' }}>
          <line x1={0} x2={slot * periods.length} y1={base} y2={base} stroke={theme.palette.divider} />
          {periods.map((period, index) => {
            const left = index * slot + (slot - bar) / 2
            const current = period.period_date === open
            const size = tall(period.actual ?? 0)
            return (
              <Tooltip key={period.period_date}
                title={`${day(period.period_date)}: ${value(period)} of ${quantity(period.target, unit)}. ${result(period)}.`}>
                <g {...markProps}>
                  <rect x={index * slot} y={0} width={slot} height={base} fill="transparent" />
                  {size > 0 && (
                    <rect x={left} y={base - size} width={bar} height={size} rx={4}
                      fill={period.met ? main : soft} stroke={main} strokeWidth="1.5"
                      strokeDasharray={current && !period.met ? '4 3' : undefined} />
                  )}
                  {period.actual === null && <text x={left + bar / 2} y={base - 6} textAnchor="middle" fontSize="12" fill={theme.palette.text.secondary}>–</text>}
                  <line x1={left - 3} x2={left + bar + 3} y1={base - tall(period.target)} y2={base - tall(period.target)}
                    stroke={theme.palette.text.primary} strokeWidth="2" />
                  {current && period.actual !== null && (
                    <text x={left + bar / 2} y={base - Math.max(size, tall(period.target)) - 6} textAnchor="middle" fontSize="12" fontWeight="800"
                      fill={theme.palette.text.primary}>{formatNumber(period.actual)}</text>
                  )}
                  {(index === 0 || index === periods.length - 1) && (
                    <text x={left + bar / 2} y={height - 5} textAnchor="middle" fontSize="11" fill={theme.palette.text.secondary}>
                      {day(period.period_date)}
                    </text>
                  )}
                </g>
              </Tooltip>
            )
          })}
        </svg>
      </Box>
      <Box sx={{ typography: 'body2' }}>{summary} Solid bars reached the target line.</Box>
      <DataTable caption="Recent periods" columns={['Starting', 'Recorded', 'Target', 'Result']}
        rows={[...periods].reverse().map((period) => [
          day(period.period_date), period.actual === null ? '–' : formatNumber(period.actual),
          formatNumber(period.target), result(period),
        ])} />
    </Stack>
  )
}
