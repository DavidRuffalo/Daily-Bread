// Ninety days as columns of Monday-start weeks. Filled days were completed; the
// days before the goal began are only faint outlines.
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Tooltip from '@mui/material/Tooltip'
import { useTheme } from '@mui/material/styles'
import type { LocalDate } from '../../lib/api/types.ts'
import { calendarCells } from '../../lib/page/chart.ts'
import { addDays, count, formatDate } from '../../lib/page/format.ts'
import type { GoalAccent } from '../../lib/page/goals.ts'
import { pop } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'
import DataTable from './DataTable.tsx'
import { markProps } from './markProps.ts'
import { useWidth } from './useWidth.ts'

type Props = { from: LocalDate; to: LocalDate; dates: LocalDate[]; color: GoalAccent }

const day = (date: LocalDate) => formatDate(date, { month: 'short', day: 'numeric' })

export default function CalendarGrid({ from, to, dates, color }: Props) {
  const theme = useTheme()
  const { main, soft } = theme.palette[color]
  const [ref, width] = useWidth()
  const before = useInitial(new Set(dates))
  const start = addDays(to, -89)
  const cells = calendarCells(start, to, dates)
  const weeks = cells[cells.length - 1].week + 1
  const left = 30
  const top = 16
  const step = Math.min(26, Math.floor((width - left) / weeks))
  const size = step - 3
  const total = dates.length
  const summary = `${count(total, 'completed day')} between ${day(from)} and ${day(to)}.`

  return (
    <Stack spacing={1}>
      <Box ref={ref} sx={{ width: '100%' }}>
        <svg role="img" aria-label={summary} width={left + weeks * step} height={top + 7 * step}
          style={{ display: 'block', margin: '0 auto' }}>
          {['Mon', '', 'Wed', '', 'Fri', '', ''].map((name, row) => name && (
            <text key={row} x={0} y={top + row * step + size / 2 + 4} fontSize="11" fill={theme.palette.text.secondary}>{name}</text>
          ))}
          {cells.filter((cell) => cell.date.endsWith('-01') || cell.date === start).map((cell) => (
            // A month is named over the week it starts in.
            (cell.date !== start || Number(start.slice(8)) < 15) && (
              <text key={cell.date} x={left + cell.week * step} y={11} fontSize="11" fill={theme.palette.text.secondary}>
                {formatDate(cell.date, { month: 'short' })}
              </text>
            )
          ))}
          {cells.map((cell) => {
            const early = cell.date < from
            return (
              <Tooltip key={cell.date} disableInteractive
                title={`${day(cell.date)}: ${early ? 'before this goal began' : cell.done ? 'completed' : 'not recorded'}`}>
                <Box component="rect" {...markProps} x={left + cell.week * step} y={top + cell.day * step} width={size} height={size} rx={4}
                  data-done={cell.done || undefined}
                  fill={cell.done ? main : early ? 'transparent' : soft}
                  stroke={cell.today ? theme.palette.text.primary : early ? theme.palette.divider : 'none'}
                  strokeWidth={cell.today ? 2 : 1}
                  sx={cell.done && !before.has(cell.date)
                    ? { transformBox: 'fill-box', transformOrigin: 'center', animation: `${pop} 700ms ease-out` }
                    : undefined} />
              </Tooltip>
            )
          })}
        </svg>
      </Box>
      <Box sx={{ typography: 'body2' }}>
        {total === 0 ? 'Mark a day done to start filling the calendar.' : summary}
      </Box>
      {total > 0 && (
        <DataTable caption="Completed days" columns={['Completed on']}
          rows={[...dates].sort().reverse().map((date) => [formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })])} />
      )}
    </Stack>
  )
}
