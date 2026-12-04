// The written response, asked for before the record is confirmed. It is saved
// with the goal and never posted by itself.
import type { FormEvent } from 'react'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import type { GoalItem } from '../../lib/api/types.ts'
import { goalAccent, quantity } from '../../lib/page/goals.ts'
import { rise } from '../motion/animations.ts'
import type { Entry } from './useGoalEntry.ts'

type Props = {
  goal: GoalItem
  entry: Entry
  text: string
  sending: boolean
  onChange: (text: string) => void
  onConfirm: () => void
  onCancel: () => void
}

const limit = 1000

function confirmLabel(goal: GoalItem, entry: Entry): string {
  if (entry.kind === 'incomplete') return 'Report not yet'
  if (entry.kind === 'complete') return 'Mark done'
  const amount = quantity(entry.amount ?? 0, goal.unit)
  return entry.kind === 'add' ? `Add ${amount}` : `Save ${amount}`
}

export default function ResponsePanel({ goal, entry, text, sending, onChange, onConfirm, onCancel }: Props) {
  const color = goalAccent(goal)
  // Saying "not yet" never requires an explanation.
  const required = goal.response.mode === 'required' && entry.kind !== 'incomplete'
  const length = Array.from(text.trim()).length
  const ready = length <= limit && (!required || length > 0)
  const labelId = `prompt-${goal.id}`

  function submit(event: FormEvent) {
    event.preventDefault()
    if (ready) onConfirm()
  }

  return (
    <Stack component="form" spacing={1.5} onSubmit={submit} aria-labelledby={labelId} data-response
      sx={(theme) => ({
        bgcolor: `${color}.soft`, borderRadius: 1, p: 2, textAlign: 'left',
        animation: `${rise} ${theme.motion.quick * 2}ms ease-out`,
      })}>
      <Typography component="p" id={labelId} sx={{ fontWeight: 700 }}>{goal.response.prompt}</Typography>
      <TextField multiline minRows={2} autoFocus value={text} disabled={sending} color={color}
        label={required ? 'Your response' : 'Your response (optional)'} error={length > limit}
        onChange={(event) => onChange(event.target.value)}
        helperText={length > limit - 200 ? `${length} of ${limit} characters` : 'Saved with this goal. Not posted to the community.'}
        slotProps={{ htmlInput: { 'aria-describedby': labelId, 'aria-required': required } }}
        // The lighter method color is too faint for a label on its own tint.
        sx={{ '& .MuiInputBase-root': { bgcolor: 'background.paper' }, '& .MuiInputLabel-root.Mui-focused': { color: `${color}.dark` } }} />
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
        <Button type="submit" variant="contained" color={color} disabled={sending || !ready} sx={{ minHeight: 44 }}>
          {sending ? 'Saving…' : confirmLabel(goal, entry)}
        </Button>
        <Button color="inherit" onClick={onCancel} disabled={sending} sx={{ minHeight: 44 }}>Cancel</Button>
      </Stack>
    </Stack>
  )
}
