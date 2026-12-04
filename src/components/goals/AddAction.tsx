// Adding to a total: the running figure, a bar of blocks toward the target,
// one-tap amounts, and a field for anything else.
import AddIcon from '@mui/icons-material/Add'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalItem } from '../../lib/api/types.ts'
import { formatNumber, goalAccent, lastAmount, periodPhrase, quantity } from '../../lib/page/goals.ts'
import Meter from '../viz/Meter.tsx'
import { useCountUp } from '../viz/useCountUp.ts'
import AmountField from './AmountField.tsx'
import type { Entry, GoalEntry } from './useGoalEntry.ts'

type Props = { goal: GoalItem; active: boolean; busy: boolean; entry: GoalEntry; onChoose: (entry: Entry) => void }

export default function AddAction({ goal, active, busy, entry, onChoose }: Props) {
  const color = goalAccent(goal)
  const own = goal.me?.period ? goal.me : null
  // Without an individual target there is only what this person has put in.
  const value = own ? own.actual ?? 0 : goal.collective?.my_contribution ?? 0
  const target = own?.target ?? null
  const shown = useCountUp(value, 600)
  const last = lastAmount(goal)
  const chips = [...new Set([1, ...(last !== null && last > 0 ? [last] : [])])]
  const whose = goal.creator && !goal.creator.is_you ? 'Logged' : 'Your contribution'
  const when = periodPhrase(own ? goal.rhythm : goal.collective_rhythm)
  const extra = target !== null ? value - target : 0

  return (
    <Stack spacing={1.5}>
      <Box>
        {!own && <Typography variant="overline" sx={{ fontWeight: 700 }}>{whose}</Typography>}
        <Stack direction="row" useFlexGap spacing={1} sx={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
          <Typography component="span" data-figure sx={{ fontSize: '3rem', fontWeight: 800, lineHeight: 1, color: `${color}.main` }}>
            {formatNumber(shown)}
          </Typography>
          <Typography component="span" variant="h6" sx={{ fontWeight: 600 }}>
            {target !== null ? `of ${quantity(target, goal.unit)} ${when}` : `${goal.unit ?? ''} ${when}`}
          </Typography>
        </Stack>
      </Box>
      {target !== null && (
        <Box>
          <Meter value={value} target={target} color={color}
            label={`${formatNumber(value)} of ${quantity(target, goal.unit)} ${when}`} />
          {extra > 0 && (
            <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 700 }}>
              Target met · +{quantity(extra, goal.unit)} extra
            </Typography>
          )}
          {extra === 0 && <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 700 }}>Target met</Typography>}
          {extra < 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{formatNumber(-extra)} more to go</Typography>
          )}
        </Box>
      )}
      {active && (
        <Stack spacing={1}>
          <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
            {chips.map((amount) => (
              <Button key={amount} variant="outlined" color={color} startIcon={<AddIcon />} disabled={busy}
                onClick={() => onChoose({ kind: 'add', amount })}
                aria-label={`Add ${quantity(amount, goal.unit)}`} sx={{ minHeight: 44, minWidth: 88, bgcolor: 'background.paper' }}>
                {formatNumber(amount)}
              </Button>
            ))}
          </Stack>
          <AmountField label="Other amount" submit="Add" method="add" unit={goal.unit} color={color}
            text={entry.amountText} busy={busy} onChange={entry.setAmountText}
            onSubmit={(amount) => onChoose({ kind: 'add', amount })} />
        </Stack>
      )}
    </Stack>
  )
}
