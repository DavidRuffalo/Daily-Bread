import { useRef, useState } from 'react'
import { Link } from 'react-router'
import AddIcon from '@mui/icons-material/Add'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useGroups } from '../context/GroupsContext'
import { useGroupActivity } from '../hooks/useGroupActivity'
import ContentCard from './layout/ContentCard'
import PageHeading from './layout/PageHeading'
import CreateGroupForm from './CreateGroupForm'
import GroupCard from './GroupCard'

const tileGrid = {
  display: 'grid',
  gap: 2,
  gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
} as const

// My groups (home): one tile per group, plus creating a group.
export default function GroupsDashboard({ userId }: { userId: string }) {
  const { groups, loading, loadError, pinnedGroupIds, toggleGroupPin, reload } = useGroups()
  const { activity, loading: activityLoading, failed: activityFailed, retry: retryActivity } =
    useGroupActivity(groups.map((group) => group.id), userId)
  const [showCreate, setShowCreate] = useState(false)
  const [created, setCreated] = useState('')
  const [search, setSearch] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const query = groups.length > 1 ? search.trim().normalize('NFKC').toLocaleLowerCase() : ''
  const visibleGroups = query ? groups.filter((group) => group.name.normalize('NFKC').toLocaleLowerCase().includes(query)) : groups

  const createForm = (
    <ContentCard>
      <CreateGroupForm
        onCreated={(group) => {
          setShowCreate(false)
          setSearch('')
          setCreated(`Created ${group.name}. You are the owner.`)
        }}
        onCancel={groups.length > 0 ? () => setShowCreate(false) : undefined}
      />
    </ContentCard>
  )

  return (
    <Stack component="section" spacing={2} aria-labelledby="groups-heading">
      <PageHeading
        id="groups-heading"
        title="My groups"
        actions={(
          <>
            <Button component={Link} to="/today">Today</Button>
            {groups.length > 0 && !showCreate && (
              <Button variant="outlined" startIcon={<AddIcon />} onClick={() => { setCreated(''); setShowCreate(true) }}>
                New group
              </Button>
            )}
          </>
        )}
      />
      {created && <Alert severity="success" role="status" onClose={() => setCreated('')}>{created}</Alert>}

      {loading ? (
        <Box sx={tileGrid} role="status" aria-label="Loading your groups">
          <Skeleton variant="rounded" height={170} />
          <Skeleton variant="rounded" height={170} />
        </Box>
      ) : loadError ? (
        <ContentCard>
          <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
            <p role="alert">{loadError}</p>
            <Button onClick={reload}>Try again</Button>
          </Stack>
        </ContentCard>
      ) : groups.length === 0 ? (
        <>
          <ContentCard>
            <Stack spacing={1}>
              <h2>Welcome to Daily Bread</h2>
              <p>
                Start a group and invite the people you want to stay consistent with,
                or open an invite link from a friend to join theirs.
              </p>
            </Stack>
          </ContentCard>
          {createForm}
        </>
      ) : (
        <>
          {showCreate && createForm}
          {activityFailed && (
            <Alert severity="warning" action={<Button color="inherit" onClick={retryActivity}>Try again</Button>}>
              Unable to load this week's activity.
            </Alert>
          )}
          {groups.length > 1 && (
            <TextField id="group-search" label="Search groups" type="search" size="small" value={search}
              inputRef={searchInput} onChange={(event) => setSearch(event.target.value)}
              sx={{ width: { xs: '100%', sm: 320 } }} />
          )}
          {visibleGroups.length ? (
            <Box sx={tileGrid}>
              {visibleGroups.map((group) => (
                <GroupCard
                  key={group.id}
                  group={group}
                  isOwner={group.created_by === userId}
                  pinned={pinnedGroupIds.has(group.id)}
                  onTogglePin={() => toggleGroupPin(group.id)}
                  activity={activity[group.id]}
                  activityLoading={activityLoading}
                />
              ))}
            </Box>
          ) : (
            <ContentCard>
              <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
                <Typography role="status">No groups match your search.</Typography>
                <Button onClick={() => { setSearch(''); searchInput.current?.focus() }}>Clear search</Button>
              </Stack>
            </ContentCard>
          )}
        </>
      )}
    </Stack>
  )
}
