import { useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import { supabase } from '../../lib/supabase'

type Props = {
  groupId: string
  prompt: string
  disabled: boolean
  onSaved: (prompt: string) => void
}

// Owner-only: change the group's check-in question for future check-ins.
// Key it by the current prompt so the draft resets when the question changes.
export default function QuestionEditor({ groupId, prompt, disabled, onSaved }: Props) {
  const [draft, setDraft] = useState(prompt)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || disabled) return
    const trimmed = draft.trim()
    if (Array.from(trimmed).length < 1 || Array.from(trimmed).length > 300) {
      setError('Write a question between 1 and 300 characters.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const { data, error } = await supabase.rpc('set_check_in_prompt', { target_group_id: groupId, new_prompt: trimmed })
      if (error) {
        if (error.code === '42501') setError('Only the group owner can change the question.')
        else if (error.code === '22023') setError('Write a question between 1 and 300 characters.')
        else setError('Unable to confirm the question was saved. Check your connection and try again. Your draft has been kept.')
        return
      }
      onSaved(data as string)
    } catch {
      setError('Unable to confirm the question was saved. Check your connection and try again. Your draft has been kept.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Stack component="form" spacing={2} onSubmit={save} aria-label="Edit check-in question" aria-busy={saving}>
      <TextField label="Check-in question" required multiline minRows={2} value={draft}
        helperText="Between 1 and 300 characters. Changes apply to future check-ins."
        disabled={disabled || saving}
        onChange={(event) => { setDraft(event.target.value); setError('') }} />
      <Button type="submit" variant="outlined" sx={{ alignSelf: 'flex-start' }}
        disabled={disabled || saving || !draft.trim() || draft.trim() === prompt}>
        {saving ? 'Saving question...' : 'Save question'}
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  )
}
