// A member's own target on a personalized goal.
import { useState, type FormEvent } from 'react'
import Tune from '@mui/icons-material/Tune'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import type { AppError } from '../../lib/api/errors.ts'
import type { GoalItem, LocalDate } from '../../lib/api/types.ts'
import { count } from '../../lib/page/format.ts'
import { goalAccent, parseTarget, pendingTargetText, quantity } from '../../lib/page/goals.ts'
import { useAnnounce } from '../motion/announce.ts'
import { useGoalActions } from './actions.ts'

export default function TargetPicker({ goal, today, zone }: { goal: GoalItem; today: LocalDate; zone: string }) {
  const actions = useGoalActions()
  const announce = useAnnounce()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const [error, setError] = useState<AppError | null>(null)
  const [saving, setSaving] = useState(false)
  const me = goal.me
  if (!me?.period) return null
  const pending = me.pending_target
  const target = me.target ?? 0
  const color = goalAccent(goal)
  const days = goal.method === 'complete'
  const current = days ? count(target, 'day') : quantity(target, goal.unit)

  async function save(event: FormEvent) {
    event.preventDefault()
    const parsed = parseTarget(text, goal)
    if ('error' in parsed) return setProblem(parsed.error)
    setSaving(true)
    setError(null)
    const failed = await actions.setTarget(goal.id, parsed.value)
    setSaving(false)
    if (failed) return setError(failed)
    setEditing(false)
    announce('Your target was saved.')
  }

  if (!me.can_set_target && !pending) return null
  return (
    <Stack spacing={1} data-target>
      <Stack direction="row" useFlexGap spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>Your target: {current}</Typography>
        {me.can_set_target && !editing && (
          <Button size="small" color={color} startIcon={<Tune />} sx={{ minHeight: 44 }}
            onClick={() => { setText(String(pending?.target ?? target)); setProblem(''); setError(null); setEditing(true) }}>
            Change my target
          </Button>
        )}
      </Stack>
      {pending && <Typography variant="body2">{pendingTargetText(goal, pending, today, zone)}</Typography>}
      {editing && me.can_set_target && (
        <Stack component="form" spacing={1} onSubmit={save} noValidate>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
            <TextField size="small" label={days ? 'Days' : `Target (${goal.unit})`} value={text} autoFocus color={color}
              disabled={saving} error={!!problem} helperText={problem || (goal.rhythm === 'one_time'
                ? 'Applies right away.'
                : 'Your first choice applies now; later changes start next period.')}
              onChange={(event) => { setText(event.target.value); setProblem('') }}
              slotProps={{ htmlInput: { inputMode: 'decimal' } }}
              sx={{ flex: '1 1 0', minWidth: 0, '& .MuiInputBase-root': { minHeight: 44 } }} />
            <Button type="submit" variant="contained" color={color} disabled={saving || !text.trim()} sx={{ minHeight: 44 }}>
              Save
            </Button>
          </Stack>
          <Button color="inherit" onClick={() => setEditing(false)} disabled={saving} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
            Cancel
          </Button>
        </Stack>
      )}
      {error && <Alert severity="error">{error.message}</Alert>}
    </Stack>
  )
}
