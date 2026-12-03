// Past check-in periods. Each state has its own mark and words, not colour
// alone, and the same facts are available as a table.
import { useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import type { CheckInHistory, LocalDate } from '../../lib/api/types.ts'
import { formatDate, weekdayNames } from '../../lib/page/format.ts'
import { calendar, isWeekly, periodState, type Day, type DayState, type Period, type Week } from '../../lib/page/history.ts'
import { groupResult, stateLabels } from './historyWords.ts'

const marks: Record<DayState, string> = { checked: '✓', missed: '–', neutral: '·', open: '…', none: '' }
const looks: Record<DayState, object> = {
  checked: { bgcolor: 'sprout.main', color: 'sprout.contrastText', border: '2px solid', borderColor: 'sprout.main' },
  missed: { bgcolor: 'neutral.soft', color: 'neutral.main', border: '2px solid', borderColor: 'neutral.main' },
  neutral: { bgcolor: 'neutral.soft', color: 'neutral.main', border: '2px dotted', borderColor: 'neutral.main' },
  open: { bgcolor: 'pending.soft', color: 'pending.main', border: '2px dashed', borderColor: 'pending.main' },
  none: { color: 'text.secondary', border: '2px solid transparent' },
}

function described(day: Day, zone: string): string {
  const date = formatDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })
  if (!day.period) return `${date}: ${stateLabels.none}.`
  const span = isWeekly(day.period, zone) ? ` (week of ${formatDate(day.period.period_date, { month: 'short', day: 'numeric' })})` : ''
  return `${date}${span}: ${stateLabels[day.state]}. Group: ${groupResult(day.period.group)}.`
}

export default function HistoryCalendar({ history, zone }: { history: CheckInHistory; zone: string }) {
  const [selected, setSelected] = useState<LocalDate | null>(null)
  const weeks = calendar(history, zone)
  const chosen = weeks.flatMap((week) => week.days).find((day) => day?.date === selected) ?? null
  // Newest week first, so today is at the top.
  const rows = [...weeks].reverse()

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap' }} component="ul" aria-label="Legend"
        style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {(['checked', 'missed', 'neutral', 'open'] as const).map((state) => (
          <Stack component="li" key={state} direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Box aria-hidden="true" sx={{ ...looks[state], width: 22, height: 22, borderRadius: 0.5, display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 800 }}>
              {marks[state]}
            </Box>
            <Typography variant="body2">{stateLabels[state]}</Typography>
          </Stack>
        ))}
        <Stack component="li" direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
          <Box aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'harvest.main' }} />
          <Typography variant="body2">Group met it</Typography>
        </Stack>
      </Stack>

      <Box role="group" aria-label="Check-in calendar" sx={{ maxWidth: 520 }}>
        <Box aria-hidden="true" sx={week}>
          <span />
          {weekdayNames.map((name) => <Typography key={name} variant="caption" sx={{ textAlign: 'center', fontWeight: 700 }}>{name}</Typography>)}
        </Box>
        {rows.map((row, index) => {
          const month = monthOf(row)
          const labelled = index === 0 || monthOf(rows[index - 1]) !== month
          return (
            <Box key={row.start} sx={week}>
              <Typography variant="caption" aria-hidden="true" sx={{ alignSelf: 'center', fontWeight: 700 }}>{labelled ? month : ''}</Typography>
              {row.days.map((day, column) => day ? (
                <ButtonBase key={day.date} onClick={() => setSelected(day.date)} data-state={day.state}
                  aria-label={described(day, zone)} aria-pressed={selected === day.date}
                  sx={{
                    ...looks[day.state], position: 'relative', minHeight: 44, borderRadius: 0.75, flexDirection: 'column',
                    outline: selected === day.date ? '3px solid' : 'none', outlineColor: 'primary.main',
                    '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                  }}>
                  <Typography component="span" variant="caption" sx={{ lineHeight: 1.1 }}>{Number(day.date.slice(8))}</Typography>
                  <Typography component="span" variant="body2" sx={{ lineHeight: 1.1, fontWeight: 800 }}>{marks[day.state]}</Typography>
                  {day.period?.group.outcome === 'success' && (
                    <Box component="span" sx={{ position: 'absolute', top: 3, right: 3, width: 8, height: 8, borderRadius: '50%', bgcolor: 'harvest.main', border: '1px solid white' }} />
                  )}
                </ButtonBase>
              ) : <span key={column} />)}
            </Box>
          )
        })}
      </Box>

      <Typography role="status" sx={{ minHeight: 24 }}>
        {chosen ? described(chosen, zone) : 'Choose a day to see its result.'}
      </Typography>

      <details>
        <summary>Show as table</summary>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small" aria-label="Check-in periods">
            <TableHead>
              <TableRow><TableCell>Period</TableCell><TableCell>You</TableCell><TableCell>Group</TableCell></TableRow>
            </TableHead>
            <TableBody>
              {[...history.periods].reverse().map((period) => <Row key={period.period_date} period={period} zone={zone} />)}
            </TableBody>
          </Table>
        </Box>
      </details>
    </Stack>
  )
}

const week = { display: 'grid', gridTemplateColumns: '2.5rem repeat(7, minmax(0, 1fr))', gap: 0.5, mb: 0.5 }

// The month of the latest day shown in the week.
function monthOf(row: Week): string {
  const shown = row.days.filter((day) => day !== null)
  return formatDate(shown[shown.length - 1]?.date ?? row.start, { month: 'short' })
}

function Row({ period, zone }: { period: Period; zone: string }) {
  return (
    <TableRow>
      <TableCell>{isWeekly(period, zone) ? 'Week of ' : ''}{formatDate(period.period_date, { month: 'short', day: 'numeric', year: 'numeric' })}</TableCell>
      <TableCell>{stateLabels[periodState(period)]}</TableCell>
      <TableCell>{groupResult(period.group)}</TableCell>
    </TableRow>
  )
}
