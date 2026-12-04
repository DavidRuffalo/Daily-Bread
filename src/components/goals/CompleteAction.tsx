// Checking something off: one round button that closes into a tick, and, for
// goals counted in days, a slot for each day the period asks for.
import { useEffect, useRef } from 'react'
import CheckIcon from '@mui/icons-material/Check'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalItem } from '../../lib/api/types.ts'
import { formatNumber, goalAccent, isDone } from '../../lib/page/goals.ts'
import { drawStem, pop, ripple, stamp } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'
import type { Entry } from './useGoalEntry.ts'

type Props = {
  goal: GoalItem
  // Whether the viewer may record now.
  active: boolean
  // The entry on its way, or waiting for a written response.
  busy: boolean
  onChoose: (entry: Entry) => void
}

export default function CompleteAction({ goal, active, busy, onChoose }: Props) {
  const done = isDone(goal)
  const wasDone = useInitial(done)
  const changed = done && !wasDone
  const color = goalAccent(goal)
  const once = (goal.rhythm ?? goal.collective_rhythm) === 'one_time'
  const reported = goal.me?.reported_incomplete_today ?? false
  const label = done ? (once ? 'Completed' : 'Done today') : once ? 'Mark complete' : 'Mark done'
  const state = useRef<HTMLDivElement>(null)

  // The focused button is replaced by the result; keep focus in place.
  const pressed = useRef(false)
  useEffect(() => {
    if (changed && pressed.current) state.current?.focus()
  }, [changed])

  const dial = (
    <Box sx={{ position: 'relative', width: 120, height: 120 }}>
      {changed && (
        <Box aria-hidden="true" sx={{
          position: 'absolute', inset: 0, borderRadius: '50%', border: 4, borderColor: `${color}.main`,
          opacity: 0, animation: `${ripple} 800ms ease-out 250ms`,
        }} />
      )}
      <Box aria-hidden="true" data-done={done || undefined} sx={{
        position: 'absolute', inset: 0, borderRadius: '50%', display: 'grid', placeItems: 'center',
        bgcolor: done ? `${color}.main` : `${color}.soft`,
        border: 4, borderStyle: done || active ? 'solid' : 'dashed', borderColor: `${color}.main`,
        animation: changed ? `${stamp} 450ms ease-out` : 'none',
      }}>
        <Box component="svg" viewBox="0 0 48 48" sx={{ width: 64, height: 64, color: done ? `${color}.contrastText` : `${color}.main` }}>
          <Box component="path" d="M10 25 L20 35 L39 14" pathLength={1} sx={{
            fill: 'none', stroke: 'currentColor', strokeWidth: 6, strokeLinecap: 'round', strokeLinejoin: 'round',
            opacity: done ? 1 : 0.28, strokeDasharray: 1,
            animation: changed ? `${drawStem} 500ms ease-out 200ms both` : 'none',
          }} />
        </Box>
      </Box>
    </Box>
  )

  return (
    <Stack spacing={1.5} sx={{ alignItems: 'center', textAlign: 'center' }}>
      {active && !done ? (
        <ButtonBase data-primary onClick={() => { pressed.current = true; onChoose({ kind: 'complete' }) }}
          disabled={busy} focusRipple sx={(theme) => ({
            flexDirection: 'column', gap: 1, borderRadius: 2, p: 1, minWidth: 160,
            transition: theme.transitions.create('transform', { duration: theme.motion.quick }),
            '&:hover': { transform: 'translateY(-2px)' }, '&:active': { transform: 'scale(0.96)' },
            '&.Mui-focusVisible': { outline: '3px solid', outlineColor: `${theme.palette[color].main}`, outlineOffset: 2 },
          })}>
          {dial}
          <Typography component="span" variant="h6" sx={{ fontWeight: 800 }}>{label}</Typography>
        </ButtonBase>
      ) : (
        <Stack ref={state} tabIndex={-1} spacing={1} sx={{ alignItems: 'center', p: 1, outline: 'none' }}>
          {dial}
          <Typography variant="h6" component="p" sx={{ fontWeight: 800 }}>{done ? label : 'Not completed'}</Typography>
        </Stack>
      )}
      <DaySlots goal={goal} />
      {active && !done && (reported ? (
        <Typography variant="body2" color="text.secondary">You reported “not yet” today. You can still mark it done.</Typography>
      ) : (
        <Button color="inherit" onClick={() => onChoose({ kind: 'incomplete' })} disabled={busy}
          sx={{ minHeight: 44, color: 'text.secondary' }}>
          Not yet today
        </Button>
      ))}
    </Stack>
  )
}

// One slot per day a weekly or 30-day target asks for.
function DaySlots({ goal }: { goal: GoalItem }) {
  const me = goal.me
  const done = me?.actual ?? 0
  const before = useInitial(done)
  if (!me?.period || (goal.rhythm !== 'weekly' && goal.rhythm !== 'every_30_days')) return null
  const target = me.target ?? 0
  const color = goalAccent(goal)
  const small = target > 10
  const extra = done - target
  return (
    <Box role="img" aria-label={`${formatNumber(done)} of ${target} days done`} sx={{
      display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: small ? '4px' : 1, maxWidth: 300,
    }}>
      {Array.from({ length: target }, (_, index) => {
        const filled = index < done
        return (
          <Box key={index} data-filled={filled || undefined} sx={{
            width: small ? 18 : 32, height: small ? 18 : 32, borderRadius: small ? '4px' : '50%',
            display: 'grid', placeItems: 'center', border: 2, borderColor: `${color}.main`,
            bgcolor: filled ? `${color}.main` : 'transparent', color: `${color}.contrastText`,
            animation: filled && index >= before ? `${pop} 600ms ease-out` : 'none',
          }}>
            {filled && <CheckIcon sx={{ fontSize: small ? 12 : 20 }} />}
          </Box>
        )
      })}
      {extra > 0 && <Typography variant="body2" sx={{ alignSelf: 'center', fontWeight: 700 }}>+{extra} extra</Typography>}
    </Box>
  )
}
