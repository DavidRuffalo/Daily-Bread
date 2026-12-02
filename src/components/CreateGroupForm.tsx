import { useRef, useState, type FormEvent } from 'react'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import { supabase } from '../lib/supabase'
import { useGroups, type Group } from '../context/GroupsContext'

type Props = {
  onCreated: (group: Group) => void
  onCancel?: () => void
}

// Creates a group with the signed-in user as owner. A retry after an
// unconfirmed attempt reuses the same id, so it can't create a duplicate.
export default function CreateGroupForm({ onCreated, onCancel }: Props) {
  const { loading, loadError, addGroup } = useGroups()
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const request = useRef<{ id: string; name: string } | null>(null)

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creating || loading || loadError) return
    setCreateError('')
    const trimmedName = name.trim()
    if (Array.from(trimmedName).length < 1 || Array.from(trimmedName).length > 80) {
      setCreateError('Use a group name between 1 and 80 characters.')
      return
    }

    setCreating(true)
    try {
      if (!request.current || request.current.name !== trimmedName) {
        request.current = { id: crypto.randomUUID(), name: trimmedName }
      }
      const { data, error } = await supabase
        .rpc('create_group', { group_name: trimmedName, group_id: request.current.id })
        .single<Group>()
      if (error) throw error

      addGroup(data)
      setName('')
      request.current = null
      onCreated(data)
    } catch {
      setCreateError('Unable to confirm group creation. Check your connection and try again. Your group name has been kept.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <Stack component="form" onSubmit={handleCreate} spacing={2} aria-labelledby="create-group-heading" aria-busy={creating}>
      <h2 id="create-group-heading">Create a group</h2>
      <TextField
        label="Group name"
        required
        autoFocus
        value={name}
        disabled={creating}
        helperText="Between 1 and 80 characters."
        onChange={(event) => {
          setName(event.target.value)
          setCreateError('')
        }}
      />
      <Stack direction="row" spacing={1}>
        <Button type="submit" variant="contained" disabled={creating || !name.trim()}>
          {creating ? 'Creating group...' : 'Create group'}
        </Button>
        {onCancel && <Button onClick={onCancel} disabled={creating}>Cancel</Button>}
      </Stack>
      {createError && <p role="alert">{createError}</p>}
    </Stack>
  )
}
