// Members, and for the owner a quick way to invite and into the group's settings.
import { Link } from 'react-router'
import SettingsIcon from '@mui/icons-material/Settings'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Stack from '@mui/material/Stack'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import type { GroupPage } from '../lib/api/types.ts'
import GroupInviteControls from './GroupInviteControls'
import GroupMemberRoster from './GroupMemberRoster'
import LeaveGroupControl from './LeaveGroupControl'

type Props = {
  page: GroupPage
  open: boolean
  // Shown once, to the owner of a group just created.
  notice?: string | null
  onMembershipChange: () => void
  onClose: () => void
}

export default function GroupSettingsDialog({ page, open, notice, onClose, onMembershipChange }: Props) {
  const theme = useTheme()
  const small = useMediaQuery(theme.breakpoints.down('sm'))
  const { group, viewer } = page
  const owner = viewer.can_manage
  return (
    <Dialog open={open} onClose={onClose} fullScreen={small} fullWidth maxWidth="sm" aria-labelledby="group-dialog-title">
      <DialogTitle id="group-dialog-title">{owner ? 'Members and invitations' : 'Members'}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={3}>
          {notice && <Alert severity="success" role="status">{notice}</Alert>}
          {owner && <GroupInviteControls groupId={group.id} />}
          <GroupMemberRoster groupId={group.id} isOwner={owner} onMembershipChange={onMembershipChange} />
          {!owner && <LeaveGroupControl groupId={group.id} name={group.name} />}
        </Stack>
      </DialogContent>
      <DialogActions>
        {owner && (
          <Button component={Link} to={`/groups/${group.id}/manage`} startIcon={<SettingsIcon />} sx={{ mr: 'auto' }}>
            Manage group
          </Button>
        )}
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}
