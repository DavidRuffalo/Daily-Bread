// A goal's records and past periods, for whichever member is chosen.
import Box from '@mui/material/Box'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import type { ReactNode } from 'react'
import type { GoalHistory, LocalDate, Outcome } from '../../lib/api/types.ts'
import { displayName, formatDate } from '../../lib/page/format.ts'
import { formatNumber, periodDates, periodRange, quantity } from '../../lib/page/goals.ts'
import ContentCard from '../layout/ContentCard.tsx'
import RecordList from './RecordList.tsx'

type Props = {
  history: GoalHistory
  today: LocalDate
  zone: string
  // The chosen member; null for the viewer.
  memberId: string | null
  onMember: (memberId: string | null) => void
}

const outcomes: Record<Outcome, string> = {
  success: 'Reached', fail: 'Not reached', pending: 'Open', neutral: 'Didn’t count against a streak',
}

export default function GoalHistoryPanel({ history, today, zone, memberId, onMember }: Props) {
  const { goal, records, periods, collective_periods: together, group_periods: group, members } = history
  const own = history.member.is_you
  const whose = own ? 'Your' : `${displayName(history.member.display_name)}’s`
  const days = goal.method === 'complete' ? 'days' : goal.unit
  const chosen = memberId ?? members?.find((member) => member.is_you)?.member_id ?? ''
  const newest = <T,>(rows: T[]) => [...rows].reverse()
  const range = (period: { period_date: LocalDate; closes_at: string | null }) =>
    periodRange({ date: period.period_date, closes_at: period.closes_at }, zone)
  const over = (period: { period_date: LocalDate; closes_at: string | null }) => {
    if (goal.archived_at) return true
    const last = periodDates({ date: period.period_date, closes_at: period.closes_at }, zone).to
    return last !== null && last < today
  }

  return (
    <Stack spacing={2}>
      <ContentCard>
        <Stack spacing={1.5}>
          <Stack direction="row" useFlexGap spacing={2} sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography component="h2" variant="h6" sx={{ fontWeight: 700 }}>{whose} records</Typography>
            {members && members.length > 1 && (
              <TextField select size="small" label="Whose records" value={chosen} sx={{ minWidth: 200 }}
                onChange={(event) => {
                  const next = members.find((member) => member.member_id === event.target.value)
                  onMember(next && !next.is_you ? next.member_id : null)
                }}>
                {members.map((member) => (
                  <MenuItem key={member.member_id} value={member.member_id}>
                    {displayName(member.display_name)}{member.is_you && ' (you)'}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Stack>
          {records.length === 0
            ? <Typography>Nothing recorded yet.</Typography>
            : <RecordList goal={goal} records={records} today={today} zone={zone} />}
        </Stack>
      </ContentCard>

      {periods.length > 0 && (
        <Periods title={`${whose} periods`} columns={['Period', 'Recorded', 'Target', 'Result']}
          rows={newest(periods).map((period) => [
            range(period),
            period.actual === null ? '–' : formatNumber(period.actual),
            goal.method === 'complete' ? `${period.target} ${period.target === 1 ? 'day' : 'days'}` : quantity(period.target, days),
            period.met ? 'Reached'
              : period.outcome && !(goal.archived_at && period.outcome === 'pending') ? outcomes[period.outcome]
              : over(period) ? 'Not reached' : 'Open',
          ])} />
      )}
      {together.length > 0 && (
        <Periods title="Together" columns={['Period', 'Total', 'Target', 'Result']}
          rows={newest(together).map((period) => [
            range(period), formatNumber(period.total), quantity(period.target, goal.unit),
            period.met ? 'Reached' : over(period) ? 'Not reached' : 'Open',
          ])} />
      )}
      {group.length > 0 && (
        <Periods title="Group streak periods" columns={['Starting', 'Counted', 'Needed', 'Result']}
          rows={newest(group).map((period) => [
            formatDate(period.period_date, { month: 'short', day: 'numeric' }),
            period.eligible === null ? formatNumber(period.actual) : `${period.actual} of ${period.eligible}`,
            formatNumber(period.required),
            period.provisional && period.outcome === 'success' ? 'Met so far' : outcomes[period.outcome],
          ])} />
      )}
    </Stack>
  )
}

function Periods({ title, columns, rows }: { title: string; columns: string[]; rows: ReactNode[][] }) {
  return (
    <ContentCard>
      <Typography component="h2" variant="h6" sx={{ fontWeight: 700, mb: 1 }}>{title}</Typography>
      <Box tabIndex={0} role="region" aria-label={title} sx={{ overflow: 'auto', maxHeight: 360 }}>
        <Table size="small" stickyHeader aria-label={title}
          sx={{ '& th, & td': { px: 1, overflowWrap: 'normal', verticalAlign: 'top' } }}>
          <TableHead>
            <TableRow>{columns.map((column) => <TableCell key={column} sx={{ fontWeight: 700 }}>{column}</TableCell>)}</TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={index}>{row.map((cell, column) => <TableCell key={column}>{cell}</TableCell>)}</TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </ContentCard>
  )
}
