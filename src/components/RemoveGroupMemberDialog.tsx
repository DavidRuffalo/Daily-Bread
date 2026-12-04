import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import Stack from '@mui/material/Stack'
import { api } from '../lib/api'

export type RemovableMember = { id: string; joinedAt: string; name: string }

export default function RemoveGroupMemberDialog({ groupId, member, onClose, onRemoved, onRefresh }: {
  groupId: string
  member: RemovableMember
  onClose: () => void
  onRemoved: () => void
  onRefresh: () => void
}) {
  const [saving, setSaving] = useState(false)
  const [canConfirm, setCanConfirm] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  async function removeMember() {
    if (saving || !canConfirm) return
    setSaving(true)
    setErrorMessage('')
    try {
      const result = await api.removeGroupMember({
        target_group_id: groupId,
        target_member_id: member.id,
        expected_joined_at: member.joinedAt,
      })
      if (!result.ok && result.error.kind === 'conflict') {
        setCanConfirm(false)
        setErrorMessage('This membership changed. Close this dialog and review the updated member list.')
        onRefresh()
      } else if (!result.ok && result.error.kind === 'forbidden') {
        setCanConfirm(false)
        setErrorMessage('Your account cannot remove this member.')
      } else if (!result.ok) {
        throw result.error
      } else {
        onRemoved()
      }
    } catch {
      setErrorMessage('Unable to confirm the removal. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onClose={() => { if (!saving) onClose() }} aria-labelledby="remove-member-title"
      aria-describedby="remove-member-description">
      <DialogTitle id="remove-member-title" sx={{ overflowWrap: 'anywhere' }}>Remove {member.name}?</DialogTitle>
      <DialogContent>
        <Stack spacing={1}>
          <DialogContentText id="remove-member-description">
            They’ll lose access to this group. Their past check-ins will stay in its history, and they can rejoin with a valid invite.
          </DialogContentText>
          {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button autoFocus disabled={saving} onClick={onClose}>{canConfirm ? 'Cancel' : 'Close'}</Button>
        <Button color="error" variant="contained" disabled={saving || !canConfirm} onClick={removeMember}>
          {saving ? 'Removing…' : 'Remove member'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
