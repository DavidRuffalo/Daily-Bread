// Taking a measurement: the current value large, where it is headed, and a field
// for the next reading. Readings replace nothing; each one is kept.
import CheckCircle from '@mui/icons-material/CheckCircle'
import SouthEast from '@mui/icons-material/SouthEast'
import NorthEast from '@mui/icons-material/NorthEast'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalItem } from '../../lib/api/types.ts'
import { directionText, formatNumber, goalAccent, periodPhrase } from '../../lib/page/goals.ts'
import { stamp } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'
import Gauge from '../viz/Gauge.tsx'
import { useCountUp } from '../viz/useCountUp.ts'
import AmountField from './AmountField.tsx'
import type { Entry, GoalEntry } from './useGoalEntry.ts'

type Props = { goal: GoalItem; active: boolean; busy: boolean; entry: GoalEntry; onChoose: (entry: Entry) => void }

export default function UpdateAction({ goal, active, busy, entry, onChoose }: Props) {
  const me = goal.me
  const color = goalAccent(goal)
  const value = me?.actual ?? null
  const shown = useCountUp(value ?? 0, 900)
  const met = me?.met ?? false
  const wasMet = useInitial(met)
  const Arrow = goal.direction === 'decrease' ? SouthEast : NorthEast
  if (!me?.period) return null

  return (
    <Stack spacing={1.5}>
      <Box>
        <Typography variant="overline" sx={{ fontWeight: 700 }}>
          {goal.rhythm === 'one_time' ? 'Current value' : `Latest ${periodPhrase(goal.rhythm)}`}
        </Typography>
        {value === null ? (
          <Typography variant="h5" component="p" sx={{ fontWeight: 700 }}>No value recorded yet</Typography>
        ) : (
          <Stack direction="row" useFlexGap spacing={1} sx={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
            <Typography component="span" data-figure sx={{ fontSize: '3rem', fontWeight: 800, lineHeight: 1, color: `${color}.main` }}>
              {formatNumber(shown)}
            </Typography>
            <Typography component="span" variant="h6" sx={{ fontWeight: 600 }}>{goal.unit}</Typography>
          </Stack>
        )}
      </Box>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
        <Chip icon={<Arrow />} label={`Aim: ${directionText(goal, me.target ?? 0)}`} variant="outlined" color={color}
          sx={{ height: 'auto', py: 0.5, '& .MuiChip-label': { whiteSpace: 'normal' } }} />
        {met && (
          <Chip icon={<CheckCircle />} label="Target met" color={color}
            sx={{ animation: !wasMet ? `${stamp} 450ms ease-out` : 'none' }} />
        )}
      </Stack>
      {value !== null && me.ratio !== null && me.ratio !== undefined && me.baseline !== null && me.baseline !== undefined && (
        <Gauge ratio={me.ratio} baseline={me.baseline} target={me.target ?? 0} unit={goal.unit} />
      )}
      {active && (
        <AmountField label="New value" submit="Save" method="update" unit={goal.unit} color={color}
          text={entry.amountText} busy={busy} onChange={entry.setAmountText} helper="Earlier values are kept."
          onSubmit={(amount) => onChoose({ kind: 'update', amount })} />
      )}
    </Stack>
  )
}
