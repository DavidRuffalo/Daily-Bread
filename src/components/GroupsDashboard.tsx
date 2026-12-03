import { useEffect, useState } from 'react'
import AddIcon from '@mui/icons-material/Add'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import { useGroups } from '../context/GroupsContext'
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
export default function GroupsDashboard() {
  const { groups, loading, loadError, reload, refresh } = useGroups()
  const [showCreate, setShowCreate] = useState(false)
  const [created, setCreated] = useState('')

  // Check-in status may have changed since the list was read, here or elsewhere.
  useEffect(() => {
    refresh()
    const visible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', visible)
    return () => document.removeEventListener('visibilitychange', visible)
  }, [refresh])

  const createForm = (
    <ContentCard>
      <CreateGroupForm
        onCreated={(group, note) => {
          setShowCreate(false)
          setCreated(`Created ${group.name}. You are the owner.${note}`)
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
        actions={groups.length > 0 && !showCreate && (
          <Button variant="outlined" startIcon={<AddIcon />} onClick={() => { setCreated(''); setShowCreate(true) }}>
            New group
          </Button>
        )}
      />
      {created && <Alert severity="success" role="status" onClose={() => setCreated('')}>{created}</Alert>}

      {loading ? (
        <Box sx={tileGrid} role="status" aria-label="Loading your groups">
          <Skeleton variant="rounded" height={170} />
          <Skeleton variant="rounded" height={170} />
        </Box>
      ) : loadError && groups.length === 0 ? (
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
          {loadError && (
            <Alert severity="warning" action={<Button color="inherit" onClick={refresh}>Try again</Button>}>
              {loadError}
            </Alert>
          )}
          <Box sx={tileGrid}>
            {groups.map((group) => <GroupCard key={group.id} group={group} />)}
          </Box>
        </>
      )}
    </Stack>
  )
}
