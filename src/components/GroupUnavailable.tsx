import { Link } from 'react-router'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import ContentCard from './layout/ContentCard'

// The states a group's pages share before there is anything to show.
export function GroupLoading() {
  return (
    <Stack spacing={2} role="status" aria-label="Loading group">
      <Skeleton variant="rounded" height={220} />
      <Skeleton variant="rounded" height={320} />
    </Stack>
  )
}

export function GroupMissing() {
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

export function GroupError({ onRetry }: { onRetry: () => void }) {
  return (
    <Alert severity="error" action={<Button color="inherit" onClick={onRetry}>Try again</Button>}>
      Unable to load this group. Check your connection and try again.
    </Alert>
  )
}
