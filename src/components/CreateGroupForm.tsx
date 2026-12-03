import { useRef, useState, type FormEvent } from 'react'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import { api } from '../lib/api'
import { defaultIconKey } from '../lib/identity.ts'
import { useGroups, type Group } from '../context/GroupsContext'

type Props = {
  // `note` adds anything the creator should know about the new group.
  onCreated: (group: Group, note: string) => void
  onCancel?: () => void
}

// Creates a group with the signed-in user as owner and default settings. A retry after an
// unconfirmed attempt reuses the same id, so it can't create a duplicate.
export default function CreateGroupForm({ onCreated, onCancel }: Props) {
  const { loading, loadError, addGroup, refresh } = useGroups()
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
    if (!request.current || request.current.name !== trimmedName) {
      request.current = { id: crypto.randomUUID(), name: trimmedName }
    }
    const result = await api.createGroupWithConfig({
      group_id: request.current.id,
      // The group keeps its creator's time zone; its days and weeks follow it.
      config: { name: trimmedName, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    })
    setCreating(false)
    if (!result.ok) {
      setCreateError(result.error.kind === 'invalid'
        ? result.error.message
        : 'Unable to confirm group creation. Check your connection and try again. Your group name has been kept.')
      return
    }
    const group: Group = { id: result.data.group_id, name: result.data.name, role: 'owner', iconKey: defaultIconKey }
    addGroup(group)
    refresh()
    setName('')
    request.current = null
    onCreated(group, result.data.time_zone_fallback
      ? ` Your time zone was not recognized, so its days follow ${result.data.time_zone}.` : '')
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
