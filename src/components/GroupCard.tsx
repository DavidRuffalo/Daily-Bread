import { Link } from 'react-router'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardActions from '@mui/material/CardActions'
import CardContent from '@mui/material/CardContent'
import Chip from '@mui/material/Chip'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { Group } from '../context/GroupsContext'
import type { GroupActivity } from '../hooks/useGroupActivity'
import { relativeTime } from '../lib/relativeTime'

type Props = {
  group: Group
  isOwner: boolean
  activity?: GroupActivity
  activityLoading: boolean
}

// A group tile on My groups: name, role, your status today, and this week's
// activity as counts. Check in opens the group at the check-in form.
export default function GroupCard({ group, isOwner, activity, activityLoading }: Props) {
  const path = `/groups/${group.id}`
  return (
    <Card variant="outlined" sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <CardContent sx={{ flexGrow: 1, p: { xs: 2, sm: 3 } }}>
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
          <Typography component="h2" variant="h6" sx={{ fontWeight: 700 }}>{group.name}</Typography>
          <Chip size="small" label={isOwner ? 'Owner' : 'Member'} color={isOwner ? 'primary' : 'default'} variant="outlined" />
        </Stack>
        {activityLoading ? (
          <>
            <Skeleton width="55%" />
            <Skeleton width="75%" />
          </>
        ) : !activity ? (
          <Typography color="text.secondary">Activity is unavailable right now.</Typography>
        ) : (
          <Stack spacing={1}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              {activity.checkedInToday
                ? <CheckCircleIcon color="secondary" fontSize="small" />
                : <RadioButtonUncheckedIcon color="disabled" fontSize="small" />}
              <Typography>{activity.checkedInToday ? 'You checked in today' : 'Not checked in today'}</Typography>
            </Stack>
            <Typography color="text.secondary">{weekSummary(activity)}</Typography>
          </Stack>
        )}
      </CardContent>
      <CardActions sx={{ px: { xs: 2, sm: 3 }, pb: { xs: 2, sm: 3 }, pt: 0, gap: 1 }}>
        <Button component={Link} to={path} state={{ checkIn: true }} variant="contained">Check in</Button>
        <Button component={Link} to={path}>Open group →</Button>
      </CardActions>
    </Card>
  )
}

function weekSummary({ weekCount, lastAt }: GroupActivity): string {
  if (weekCount === 0 || !lastAt) return 'No check-ins yet this week'
  const count = weekCount === 1 ? '1 check-in this week' : `${weekCount} check-ins this week`
  return `${count} · last ${relativeTime(lastAt)}`
}
