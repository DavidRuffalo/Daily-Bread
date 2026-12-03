import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import List from '@mui/material/List'
import ListItem from '@mui/material/ListItem'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { supabase } from '../lib/supabase'
import ContentCard from './layout/ContentCard'

type Member = {
  display_name: string | null
  role: 'owner' | 'member'
  is_you: boolean
}

const pageSize = 20

export default function GroupMemberRoster({ groupId }: { groupId: string }) {
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    const offset = page * pageSize

    async function loadMembers() {
      try {
        const { data, error } = await supabase
          .rpc('list_group_members', { target_group_id: groupId })
          .range(offset, offset + pageSize)
          .abortSignal(request.signal)
          .returns<Member[]>()
        if (request.signal.aborted) return
        if (error || !Array.isArray(data)) {
          setFailed(true)
          return
        }
        setMembers(data)
      } catch {
        if (!request.signal.aborted) setFailed(true)
      } finally {
        if (!request.signal.aborted) setLoading(false)
      }
    }

    void loadMembers()
    return () => request.abort()
  }, [groupId, page, attempt])

  function changePage(nextPage: number) {
    setLoading(true)
    setFailed(false)
    setPage(nextPage)
  }

  return (
    <ContentCard>
      <Stack component="section" spacing={2} aria-labelledby="group-members-heading" aria-busy={loading}>
        <Typography component="h2" variant="h6" sx={{ fontWeight: 700 }} id="group-members-heading"
          tabIndex={-1} data-group-section>
          Members
        </Typography>
        {loading ? <Typography role="status">Loading members…</Typography> : failed ? (
          <Alert severity="error" action={
            <Button color="inherit" onClick={() => {
              setLoading(true)
              setFailed(false)
              setAttempt((current) => current + 1)
            }}>Retry</Button>
          }>
            Unable to load members.
          </Alert>
        ) : members.length ? (
          <List disablePadding aria-label="Group members">
            {members.slice(0, pageSize).map((member, index) => {
              const name = member.display_name?.trim() || 'Group member'
              return (
                <ListItem key={index} disableGutters sx={{ gap: 2, justifyContent: 'space-between' }}>
                  <Typography sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    {name}{member.is_you && ' (you)'}
                  </Typography>
                  <Chip size="small" variant="outlined" label={member.role === 'owner' ? 'Owner' : 'Member'} />
                </ListItem>
              )
            })}
          </List>
        ) : <Typography>No members to show on this page.</Typography>}
        {(page > 0 || members.length > pageSize) && (
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Button disabled={loading || page === 0} onClick={() => changePage(page - 1)}>Previous</Button>
            <Typography variant="body2" aria-live="polite">Page {page + 1}</Typography>
            <Button disabled={loading || failed || members.length <= pageSize} onClick={() => changePage(page + 1)}>Next</Button>
          </Stack>
        )}
      </Stack>
    </ContentCard>
  )
}
