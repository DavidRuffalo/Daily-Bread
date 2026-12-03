import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import GroupNameEditor from '../components/GroupNameEditor'
import { useGroups } from '../context/GroupsContext'
import ContentCard from '../components/layout/ContentCard'
import PageHeading from '../components/layout/PageHeading'
import CheckInFeed from '../components/checkins/CheckInFeed'
import CheckInForm from '../components/checkins/CheckInForm'
import WeeklyCheckIn from '../components/checkins/WeeklyCheckIn'
import QuestionEditor from '../components/checkins/QuestionEditor'
import GroupInviteControls from '../components/GroupInviteControls'
import GroupMemberRoster from '../components/GroupMemberRoster'
import { useGroupCheckIns } from '../hooks/useGroupCheckIns'
import { supabase } from '../lib/supabase'
import LeaveGroupControl from '../components/LeaveGroupControl'

type Group = { id: string; name: string; created_by: string }

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const groupSections = [
  { headingId: 'check-in-heading', label: 'Check in' },
  { headingId: 'feed-heading', label: 'History' },
  { headingId: 'group-members-heading', label: 'Members' },
]
const settingsSection = { headingId: 'settings-heading', label: 'Settings' }

function jumpToGroupSection(headingId: string, focusTarget?: HTMLElement | null) {
  const heading = document.getElementById(headingId)
  heading?.scrollIntoView({ block: 'start' })
  const target = focusTarget ?? heading
  target?.focus({ preventScroll: true })
}

export default function GroupPage({ userId }: { userId: string }) {
  const { groupId = '' } = useParams()
  // Remount per group and user so no state carries over between them.
  return <GroupLoader key={`${userId}-${groupId}`} groupId={groupId} userId={userId} />
}

// Loads the group (row-level security only returns groups you belong to),
// then shows its dashboard, or not-found and error states.
function GroupLoader({ groupId, userId }: { groupId: string; userId: string }) {
  const { updateGroupName } = useGroups()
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

  if (status === 'loading') {
    return (
      <Box sx={gridSx(false)} role="status" aria-label="Loading group">
        <Skeleton variant="rounded" height={320} sx={{ gridArea: 'checkin' }} />
        <Skeleton variant="rounded" height={320} sx={{ gridArea: 'feed' }} />
      </Box>
    )
  }

  if (status === 'missing') {
    return (
      <ContentCard>
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <h1>Group not found</h1>
          <p>This group doesn't exist, or you aren't a member. Ask the owner for an invite link.</p>
          <Button component={Link} to="/" variant="contained">Go to My groups</Button>
        </Stack>
      </ContentCard>
    )
  }

  if (status === 'error' || !group) {
    return (
      <Alert severity="error" action={
        <Button color="inherit" onClick={() => { setStatus('loading'); setAttempt((n) => n + 1) }}>Try again</Button>
      }>
        Unable to load this group. Check your connection and try again.
      </Alert>
    )
  }

  return <GroupDashboard group={group} userId={userId} onNameChange={(name) => {
    setGroup({ ...group, name })
    updateGroupName(group.id, name)
  }} />
}

// Desktop: check in and owner settings on the left, the feed on the right.
// Phone: one column — check in, feed, then settings.
function gridSx(withSettings: boolean) {
  return {
    display: 'grid',
    gap: 2,
    alignItems: 'start',
    gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 5fr) minmax(0, 7fr)' },
    gridTemplateAreas: {
      xs: withSettings ? '"checkin" "feed" "settings"' : '"checkin" "feed"',
      md: withSettings ? '"checkin feed" "settings feed"' : '"checkin feed"',
    },
  }
}

function GroupDashboard({ group, userId, onNameChange }: {
  group: Group
  userId: string
  onNameChange: (name: string) => void
}) {
  const isOwner = group.created_by === userId
  const {
    prompt, setPrompt, promptLoading, promptFailed, reloadPrompt, checkIns, addCheckIn,
    filter, changeFilter, loading, loadError, reload,
    hasOlder, loadingOlder, olderLoadError, loadOlder,
  } = useGroupCheckIns(group.id, userId)
  const [questionSaved, setQuestionSaved] = useState(false)
  const dashboard = useRef<HTMLDivElement>(null)
  const sectionNav = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const page = dashboard.current
    const nav = sectionNav.current
    const header = document.getElementById('app-top-bar')
    if (!page || !nav || !header) return

    const updateOffsets = () => {
      page.style.setProperty('--group-header-height', `${header.getBoundingClientRect().height}px`)
      page.style.setProperty('--group-nav-height', `${nav.getBoundingClientRect().height}px`)
    }

    updateOffsets()
    const observer = new ResizeObserver(updateOffsets)
    observer.observe(header)
    observer.observe(nav)
    return () => observer.disconnect()
  }, [])

  // Arriving from a group tile's Check in button: jump to the check-in form.
  const location = useLocation()
  const wantsCheckIn = (location.state as { checkIn?: boolean } | null)?.checkIn === true
  useEffect(() => {
    if (!wantsCheckIn) return
    const form = document.getElementById('check-in-form')
    const statusField = form?.querySelector<HTMLElement>('[role="combobox"]')
    jumpToGroupSection('check-in-heading', statusField)
  }, [location.key, wantsCheckIn])

  const sections = isOwner ? [...groupSections, settingsSection] : groupSections

  return (
    <Stack ref={dashboard} spacing={2} sx={{
      '& :where([tabindex], button, a, input, textarea, select):not(nav *)': {
        scrollMarginBlockStart: 'calc(var(--group-header-height, 65px) + var(--group-nav-height, 53px) + 12px)',
      },
      '& [data-group-section]': { outlineOffset: 4 },
    }}>
      <PageHeading title={group.name} />
      <Box>
        <Chip size="small" label={isOwner ? 'Owner' : 'Member'} color={isOwner ? 'primary' : 'default'} variant="outlined" />
      </Box>
      <Stack ref={sectionNav} component="nav" aria-label="Group sections" direction="row" useFlexGap spacing={0.5}
        sx={{
          flexWrap: 'wrap', position: 'sticky', top: 'var(--group-header-height, 65px)', zIndex: 1,
          bgcolor: 'background.default', borderBottom: 1, borderColor: 'divider', py: 0.5,
        }}>
        {sections.map(({ headingId, label }) => (
          <Button key={headingId} variant="outlined" size="small" onClick={() => jumpToGroupSection(headingId)}
            sx={{ minHeight: 44, minWidth: 0, px: { xs: 1, sm: 2 } }}>
            {label}
          </Button>
        ))}
      </Stack>
      <Box sx={{ ...gridSx(isOwner), isolation: 'isolate' }}>
        <Stack sx={{ gridArea: 'checkin' }} spacing={2}>
          <ContentCard>
            <Stack spacing={2}>
              <CheckInForm groupId={group.id} prompt={prompt} disabled={promptLoading || promptFailed} onPosted={addCheckIn} />
              {promptFailed && (
                <Alert severity="error" action={<Button color="inherit" onClick={reloadPrompt}>Try again</Button>}>
                  Unable to load the check-in question.
                </Alert>
              )}
            </Stack>
          </ContentCard>
          <WeeklyCheckIn groupId={group.id} userId={userId} question={prompt} onPosted={addCheckIn} />
        </Stack>
        <Stack sx={{ gridArea: 'feed' }} spacing={2}>
          <ContentCard>
            <CheckInFeed checkIns={checkIns} groupId={group.id} userId={userId} loading={loading} loadError={loadError} onRefresh={reload}
              filter={filter} onFilterChange={changeFilter}
              hasOlder={hasOlder} loadingOlder={loadingOlder} olderLoadError={olderLoadError} onLoadOlder={loadOlder} />
          </ContentCard>
          <GroupMemberRoster groupId={group.id} isOwner={isOwner} />
        </Stack>
        {isOwner && (
          <Box sx={{ gridArea: 'settings' }}>
            <ContentCard>
              <Stack component="section" spacing={2} aria-labelledby="settings-heading">
                <h2 id="settings-heading" tabIndex={-1} data-group-section>Group settings</h2>
                <GroupNameEditor groupId={group.id} name={group.name} onNameChange={onNameChange} />
                <Divider />
                <h3>Check-in question</h3>
                {prompt && (
                  <QuestionEditor key={prompt} groupId={group.id} prompt={prompt} disabled={promptLoading || promptFailed}
                    onSaved={(saved) => { setPrompt(saved); setQuestionSaved(true) }} />
                )}
                {questionSaved && (
                  <Alert severity="success" role="status" onClose={() => setQuestionSaved(false)}>
                    Question saved. Existing posts keep their original question.
                  </Alert>
                )}
                <Divider />
                <GroupInviteControls groupId={group.id} />
              </Stack>
            </ContentCard>
          </Box>
        )}
      </Box>
      {!isOwner && <LeaveGroupControl groupId={group.id} name={group.name} />}
    </Stack>
  )
}
