import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import { supabase } from '../lib/supabase'
import { useGroups } from '../context/GroupsContext'

type Membership = { state: 'loading' | 'absent' | 'error' } | { state: 'ready'; joinedAt: string }

export default function LeaveGroupControl({ groupId, name }: {
  groupId: string
  name: string
}) {
  const navigate = useNavigate()
  const { reload } = useGroups()
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [membership, setMembership] = useState<Membership>({ state: 'loading' })
  const [saving, setSaving] = useState(false)
  const [outdated, setOutdated] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()

    async function loadMembership() {
      try {
        const { data, error } = await supabase.from('group_members').select('joined_at')
          .eq('group_id', groupId)
          .abortSignal(controller.signal)
          .maybeSingle<{ joined_at: string }>()
        if (controller.signal.aborted) return
        if (error) throw error
        setMembership(data ? { state: 'ready', joinedAt: data.joined_at } : { state: 'absent' })
      } catch {
        if (!controller.signal.aborted) setMembership({ state: 'error' })
      }
    }

    void loadMembership()
    return () => controller.abort()
  }, [open, groupId, attempt])

  function showConfirmation() {
    setMembership({ state: 'loading' })
    setOutdated(false)
    setErrorMessage('')
    setOpen(true)
  }

  function returnToGroups() {
    reload()
    navigate('/', { replace: true })
  }

  async function confirmLeave() {
    if (!open || saving || outdated || membership.state !== 'ready') return
    setSaving(true)
    setErrorMessage('')
    try {
      const { error } = await supabase.rpc('leave_group', {
        target_group_id: groupId,
        expected_joined_at: membership.joinedAt,
      })
      if (error?.code === 'PT409') {
        setOutdated(true)
        setErrorMessage('Your membership changed. Close this dialog and open it again to confirm.')
      } else if (error?.code === '42501') {
        setOutdated(true)
        setErrorMessage('Your account cannot leave this group.')
      } else if (error) {
        throw error
      } else {
        returnToGroups()
      }
    } catch {
      setErrorMessage('Unable to confirm that you left. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Button color="error" sx={{ alignSelf: 'flex-start' }} onClick={showConfirmation}>Leave group</Button>
      <Dialog open={open} onClose={() => { if (!saving) setOpen(false) }} aria-labelledby="leave-group-title">
        <DialogTitle id="leave-group-title" sx={{ overflowWrap: 'anywhere' }}>Leave {name}?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            You’ll lose access to this group. Your past check-ins will stay in its history.
            You can rejoin with a valid invite.
          </DialogContentText>
          {membership.state === 'loading' && <DialogContentText role="status">Checking membership…</DialogContentText>}
          {membership.state === 'absent' && <DialogContentText>You’re no longer a member of this group.</DialogContentText>}
          {membership.state === 'error' && <Alert severity="error">Unable to load your membership.</Alert>}
          {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setOpen(false)}>Cancel</Button>
          {membership.state === 'error' && <Button onClick={() => {
            setMembership({ state: 'loading' })
            setAttempt((current) => current + 1)
          }}>Retry</Button>}
          {membership.state === 'absent' && <Button onClick={returnToGroups}>Back to My groups</Button>}
          {membership.state === 'ready' && (
            <Button color="error" variant="contained" disabled={saving || outdated} onClick={confirmLeave}>
              {saving ? 'Leaving…' : 'Leave this group'}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  )
}
