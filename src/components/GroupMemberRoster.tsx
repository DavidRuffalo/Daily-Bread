import { useEffect, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import List from '@mui/material/List'
import ListItem from '@mui/material/ListItem'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { supabase } from '../lib/supabase'
import ContentCard from './layout/ContentCard'
import RemoveGroupMemberDialog, { type RemovableMember } from './RemoveGroupMemberDialog'

type Member = {
  display_name: string | null
  role: 'owner' | 'member'
  is_you: boolean
  member_id?: string | null
  joined_at?: string | null
}

const pageSize = 20

export default function GroupMemberRoster({ groupId, isOwner }: { groupId: string; isOwner: boolean }) {
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<RemovableMember | null>(null)
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!notice) return
    heading.current?.scrollIntoView({ block: 'start' })
    heading.current?.focus({ preventScroll: true })
  }, [notice])

  useEffect(() => {
    const request = new AbortController()
    const offset = page * pageSize

    function readMembers(rpc: 'list_group_members' | 'list_group_members_for_owner') {
      return supabase.rpc(rpc, { target_group_id: groupId })
        .range(offset, offset + pageSize)
        .abortSignal(request.signal)
        .returns<Member[]>()
    }

    async function loadMembers() {
      try {
        let response = await readMembers(isOwner ? 'list_group_members_for_owner' : 'list_group_members')
        if (isOwner && ['PGRST202', '42883'].includes(response.error?.code ?? '') && !request.signal.aborted) {
          response = await readMembers('list_group_members')
        }
        const { data, error } = response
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
  }, [groupId, isOwner, page, attempt])

  function changePage(nextPage: number) {
    setLoading(true)
    setFailed(false)
    setPage(nextPage)
  }

  function reloadRoster() {
    changePage(0)
    setAttempt((current) => current + 1)
  }

  return (
    <ContentCard>
      <Stack component="section" spacing={2} aria-labelledby="group-members-heading" aria-busy={loading}>
        <Typography ref={heading} component="h2" variant="h6" sx={{ fontWeight: 700 }} id="group-members-heading"
          tabIndex={-1} data-group-section>
          Members
        </Typography>
        {notice && <Alert severity="success" role="status" onClose={() => setNotice('')}>{notice}</Alert>}
        {loading ? <Typography role="status">Loading members…</Typography> : failed ? (
          <Alert severity="error" action={
            <Button color="inherit" onClick={reloadRoster}>Retry</Button>
          }>
            Unable to load members.
          </Alert>
        ) : members.length ? (
          <List disablePadding aria-label="Group members">
            {members.slice(0, pageSize).map((member, index) => {
              const name = member.display_name?.trim() || 'Group member'
              const { member_id: id, joined_at: joinedAt } = member
              const removable = isOwner && member.role === 'member' && id && joinedAt ? { id, joinedAt, name } : null
              return (
                <ListItem key={member.member_id ?? index} disableGutters sx={{ gap: 1, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <Typography sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    {name}{member.is_you && ' (you)'}
                  </Typography>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Chip size="small" variant="outlined" label={member.role === 'owner' ? 'Owner' : 'Member'} />
                    {removable && (
                      <Button color="error" size="small" aria-label={`Remove ${name}`}
                        onClick={() => {
                          setNotice('')
                          setSelected(removable)
                        }}>
                        Remove
                      </Button>
                    )}
                  </Stack>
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
        {selected && (
          <RemoveGroupMemberDialog groupId={groupId} member={selected}
            onClose={() => setSelected(null)} onRefresh={reloadRoster} onRemoved={() => {
              setNotice(`${selected.name} was removed from the group.`)
              setSelected(null)
              reloadRoster()
            }} />
        )}
      </Stack>
    </ContentCard>
  )
}
