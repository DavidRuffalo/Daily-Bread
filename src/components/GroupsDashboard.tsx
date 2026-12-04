import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import AddIcon from '@mui/icons-material/Add'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import { useGroups } from '../context/GroupsContext'
import ContentCard from './layout/ContentCard'
import PageHeading from './layout/PageHeading'
import GroupCard from './GroupCard'

const tileGrid = {
  display: 'grid',
  gap: 2,
  gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
} as const

// My groups (home): one tile per group, plus the way to create one.
export default function GroupsDashboard() {
  const { groups, pinnedGroupIds, toggleGroupPin, loading, loadError, reload, refresh } = useGroups()
  const [search, setSearch] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const query = groups.length > 1 ? search.trim().normalize('NFKC').toLocaleLowerCase() : ''
  const visible = query ? groups.filter((group) => group.name.normalize('NFKC').toLocaleLowerCase().includes(query)) : groups

  // Check-in status may have changed since the list was read, here or elsewhere.
  useEffect(() => {
    refresh()
    const visible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', visible)
    return () => document.removeEventListener('visibilitychange', visible)
  }, [refresh])

  const createButton = (variant: 'contained' | 'outlined', label: string) => (
    <Button component={Link} to="/groups/new" variant={variant} startIcon={<AddIcon />}>{label}</Button>
  )

  return (
    <Stack component="section" spacing={2} aria-labelledby="groups-heading">
      <PageHeading
        id="groups-heading"
        title="My groups"
        actions={<>
          <Button component={Link} to="/today">Today</Button>
          {groups.length > 0 && createButton('outlined', 'New group')}
        </>}
      />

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
        <ContentCard>
          <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
            <h2>Welcome to Daily Bread</h2>
            <p>
              Start a group and invite the people you want to stay consistent with,
              or open an invite link from a friend to join theirs.
            </p>
            {createButton('contained', 'Create a group')}
          </Stack>
        </ContentCard>
      ) : (
        <>
          {loadError && (
            <Alert severity="warning" action={<Button color="inherit" onClick={refresh}>Try again</Button>}>
              {loadError}
            </Alert>
          )}
          {groups.length > 1 && (
            <TextField label="Search groups" type="search" size="small" value={search} inputRef={input}
              onChange={(event) => setSearch(event.target.value)} sx={{ width: { xs: '100%', sm: 320 } }} />
          )}
          {visible.length ? (
            <Box sx={tileGrid}>
              {visible.map((group) => <GroupCard key={group.id} group={group} pinned={pinnedGroupIds.has(group.id)}
                onTogglePin={() => toggleGroupPin(group.id)} />)}
            </Box>
          ) : (
            <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
              <Typography role="status">No groups match your search.</Typography>
              <Button onClick={() => { setSearch(''); input.current?.focus() }}>Clear search</Button>
            </Stack>
          )}
        </>
      )}
    </Stack>
  )
}
