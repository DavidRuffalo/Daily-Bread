import { useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import { supabase } from '../lib/supabase'

type Props = {
  groupId: string
  name: string
  onNameChange: (name: string) => void
}

export default function GroupNameEditor({ groupId, name, onNameChange }: Props) {
  const [draft, setDraft] = useState(name)
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [message, setMessage] = useState('')
  const trimmed = draft.trim()

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || trimmed === name) return
    setErrorMessage('')
    setMessage('')
    const size = Array.from(trimmed).length
    if (size < 1 || size > 80) {
      setErrorMessage('Use a group name between 1 and 80 characters.')
      return
    }

    setSaving(true)
    try {
      const { data, error } = await supabase.rpc('rename_group', {
        target_group_id: groupId,
        new_name: trimmed,
        expected_name: name,
      })
      if (error?.code === 'PT409' && error.details === 'group_name_changed') {
        const latest = await supabase.from('groups').select('name').eq('id', groupId).single<{ name: string }>()
        if (latest.error) throw latest.error
        onNameChange(latest.data.name)
        setErrorMessage('The group name changed. Review your draft before saving again.')
      } else if (error?.code === '42501') {
        setErrorMessage('Only the group owner can rename this group.')
      } else if (error?.code === '22023') {
        setErrorMessage('Use a group name between 1 and 80 characters.')
      } else if (error || typeof data !== 'string') {
        throw new Error('Group rename was not confirmed')
      } else {
        setDraft(data)
        onNameChange(data)
        setMessage('Group name saved.')
      }
    } catch {
      setErrorMessage('Unable to confirm the new name. Check your connection and try again. Your draft has been kept.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Stack component="form" spacing={2} aria-label="Rename group" aria-busy={saving} onSubmit={save}>
      <TextField label="Group name" required value={draft} disabled={saving}
        helperText="Between 1 and 80 characters."
        onChange={(event) => { setDraft(event.target.value); setErrorMessage(''); setMessage('') }} />
      <Button variant="outlined" type="submit" sx={{ alignSelf: 'flex-start' }}
        disabled={saving || !trimmed || trimmed === name}>
        {saving ? 'Saving name…' : 'Save group name'}
      </Button>
      {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
      {message && <Alert severity="success" role="status">{message}</Alert>}
    </Stack>
  )
}
