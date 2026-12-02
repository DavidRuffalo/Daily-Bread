import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import ContentCard from '../components/layout/ContentCard'
import GroupCheckIns from '../components/GroupCheckIns'
import GroupInviteControls from '../components/GroupInviteControls'
import { supabase } from '../lib/supabase'

type Group = { id: string; name: string; created_by: string }

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default function GroupPage({ userId }: { userId: string }) {
  const { groupId = '' } = useParams()
  // Remount per group and user so no state carries over between them.
  return <GroupView key={`${userId}-${groupId}`} groupId={groupId} userId={userId} />
}

function GroupView({ groupId, userId }: { groupId: string; userId: string }) {
  const validId = uuidPattern.test(groupId)
  const [group, setGroup] = useState<Group | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>(validId ? 'loading' : 'missing')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!validId) return
    let ignore = false
    const controller = new AbortController()

    async function loadGroup() {
      try {
        // Row-level security only returns groups the user belongs to.
        const { data, error } = await supabase
          .from('groups')
          .select('id, name, created_by')
          .eq('id', groupId)
          .abortSignal(controller.signal)
          .maybeSingle<Group>()
        if (ignore) return
        if (error) throw error
        setGroup(data)
        setStatus(data ? 'ready' : 'missing')
      } catch {
        if (!ignore) setStatus('error')
      }
    }

    void loadGroup()
    return () => {
      ignore = true
      controller.abort()
    }
  }, [groupId, validId, attempt])

  // Arriving from a group tile's Check in button: jump to the check-in form.
  const location = useLocation()
  const wantsCheckIn = (location.state as { checkIn?: boolean } | null)?.checkIn === true
  useEffect(() => {
    if (status !== 'ready' || !wantsCheckIn) return
    const form = document.getElementById('check-in-form')
    form?.scrollIntoView({ block: 'start' })
    form?.querySelector<HTMLElement>('[role="combobox"], textarea')?.focus()
  }, [status, wantsCheckIn])

  const back = (
    <Button component={Link} to="/" sx={{ alignSelf: 'flex-start' }}>← My groups</Button>
  )

  if (status === 'loading') return <Stack spacing={2}>{back}<p role="status">Loading group...</p></Stack>

  if (status === 'missing') {
    return (
      <Stack spacing={2}>
        {back}
        <h1>Group not found</h1>
        <p>This group doesn't exist, or you aren't a member. Ask the owner for an invite link.</p>
      </Stack>
    )
  }

  if (status === 'error' || !group) {
    return (
      <Stack spacing={2}>
        {back}
        <p role="alert">Unable to load this group. Check your connection and try again.</p>
        <Button onClick={() => { setStatus('loading'); setAttempt((n) => n + 1) }} sx={{ alignSelf: 'flex-start' }}>
          Retry loading group
        </Button>
      </Stack>
    )
  }

  const isOwner = group.created_by === userId
  return (
    <Stack component="section" spacing={2} aria-labelledby="group-heading">
      {back}
      <h1 id="group-heading">{group.name}</h1>
      <p>Your role: {isOwner ? 'Owner' : 'Member'}</p>
      <ContentCard>
        <GroupCheckIns groupId={group.id} userId={userId} isOwner={isOwner} />
      </ContentCard>
      {isOwner && (
        <ContentCard>
          <GroupInviteControls groupId={group.id} />
        </ContentCard>
      )}
    </Stack>
  )
}
