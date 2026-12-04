// What each person put in, in roster order. This is not a ranking.
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalWidgets } from '../../lib/api/types.ts'
import { count, displayName } from '../../lib/page/format.ts'
import { formatNumber, totalOf, type GoalAccent } from '../../lib/page/goals.ts'

type Props = { widget: NonNullable<GoalWidgets['contribution_breakdown']>; color: GoalAccent }

export default function BreakdownBars({ widget, color }: Props) {
  const rows = [
    ...widget.members.map((member) => ({
      name: `${displayName(member.display_name)}${member.is_you ? ' (you)' : ''}`,
      amount: member.amount, you: member.is_you, former: false,
    })),
    ...(widget.former ? [{ name: 'Former members', amount: widget.former.amount, you: false, former: true }] : []),
  ]
  const most = Math.max(...rows.map((row) => row.amount), 1)
  const gave = rows.filter((row) => row.amount > 0 && !row.former).length
  return (
    <Stack spacing={1}>
      <Typography variant="body2">
        {widget.total === 0 ? 'The first contribution shows up here.'
          : `${totalOf(widget.total, widget.unit)} in all, from ${count(gave, 'current member')}${widget.former ? ' and former members' : ''}.`}
      </Typography>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1 }}>
        {rows.map((row, index) => (
          <Box component="li" key={index} data-former={row.former || undefined}>
            <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: row.you ? 800 : 500, fontStyle: row.former ? 'italic' : 'normal' }}>
                {row.name}
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{formatNumber(row.amount)}</Typography>
            </Stack>
            <Box aria-hidden="true" sx={{ height: 10, bgcolor: 'neutral.soft', borderRadius: '4px' }}>
              <Box sx={(theme) => ({
                height: '100%', borderRadius: '4px', width: `${(row.amount / most) * 100}%`,
                bgcolor: row.former ? 'neutral.main' : `${color}.main`,
                transition: theme.transitions.create('width', { duration: theme.motion.grow }),
              })} />
            </Box>
          </Box>
        ))}
      </Box>
    </Stack>
  )
}
