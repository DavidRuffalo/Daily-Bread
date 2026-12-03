// Members, and the controls that stay here until the manage page arrives (F5).
import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Divider from '@mui/material/Divider'
import Stack from '@mui/material/Stack'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import type { GroupPage } from '../lib/api/types.ts'
import GroupInviteControls from './GroupInviteControls'
import GroupMemberRoster from './GroupMemberRoster'
import GroupNameEditor from './GroupNameEditor'
import LeaveGroupControl from './LeaveGroupControl'
import QuestionEditor from './QuestionEditor'

type Props = {
  page: GroupPage
  open: boolean
  onClose: () => void
  onRenamed: (name: string) => void
  onChanged: () => void
}

export default function GroupSettingsDialog({ page, open, onClose, onRenamed, onChanged }: Props) {
  const theme = useTheme()
  const small = useMediaQuery(theme.breakpoints.down('sm'))
  const { group, viewer, check_in: checkIn } = page
  const [saved, setSaved] = useState(false)
  const owner = viewer.can_manage
  return (
    <Dialog open={open} onClose={onClose} fullScreen={small} fullWidth maxWidth="sm" aria-labelledby="group-dialog-title">
      <DialogTitle id="group-dialog-title">{owner ? 'Members and settings' : 'Members'}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={3}>
          <GroupMemberRoster groupId={group.id} />
          {owner ? (
            <>
              <GroupInviteControls groupId={group.id} />
              <Divider />
              <GroupNameEditor groupId={group.id} name={group.name} onNameChange={onRenamed} />
              {checkIn.question && (
                <>
                  <Divider />
                  <QuestionEditor key={checkIn.question} groupId={group.id} prompt={checkIn.question} disabled={false}
                    onSaved={() => { setSaved(true); onChanged() }} />
                </>
              )}
              {saved && (
                <Alert severity="success" role="status" onClose={() => setSaved(false)}>
                  Question saved. Earlier answers keep the question they answered.
                </Alert>
              )}
            </>
          ) : (
            <LeaveGroupControl groupId={group.id} name={group.name} />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}
