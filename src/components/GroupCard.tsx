import { Link } from 'react-router'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import PushPinIcon from '@mui/icons-material/PushPin'
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined'
import IconButton from '@mui/material/IconButton'
import HotelIcon from '@mui/icons-material/Hotel'
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked'
import Avatar from '@mui/material/Avatar'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardActions from '@mui/material/CardActions'
import CardContent from '@mui/material/CardContent'
import Chip from '@mui/material/Chip'
import LinearProgress from '@mui/material/LinearProgress'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { Group } from '../context/GroupsContext'
import type { GroupOverview } from '../lib/api/types.ts'
import { toIconKey } from '../lib/identity.ts'
import { groupIcons } from '../lib/identityAssets.ts'
import { count } from '../lib/page/format.ts'
import { periodNameOf } from '../lib/page/overview.ts'

// A group tile on My groups: identity, role, and where the current check-in
// period stands, as the group's own calendar has it.
export default function GroupCard({ group, pinned, onTogglePin }: { group: Group; pinned: boolean; onTogglePin: () => void }) {
  const path = `/groups/${group.id}`
  const checkIn = group.overview?.check_in
  const open = !!checkIn?.period && !checkIn.credited
  const Icon = groupIcons[toIconKey(group.iconKey)]
  return (
    <Card variant="outlined" sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <CardContent sx={{ flexGrow: 1, p: { xs: 2, sm: 3 } }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 2 }}>
          <Avatar variant="rounded" aria-hidden="true" sx={{ bgcolor: 'sprout.main', width: 48, height: 48 }}>
            <Icon />
          </Avatar>
          <Typography component="h2" variant="h6" sx={{ fontWeight: 700, flexGrow: 1, minWidth: 0 }}>{group.name}</Typography>
          <Chip size="small" label={group.role === 'owner' ? 'Owner' : 'Member'}
            color={group.role === 'owner' ? 'primary' : 'default'} variant="outlined" />
        </Stack>
        {group.overview ? <Status overview={group.overview} /> : <><Skeleton width="55%" /><Skeleton width="75%" /></>}
      </CardContent>
      <CardActions sx={{ px: { xs: 2, sm: 3 }, pb: { xs: 2, sm: 3 }, pt: 0, gap: 1 }}>
        {open && <Button component={Link} to={path} state={{ checkIn: true }} variant="contained">Check in</Button>}
        <Button component={Link} to={path} variant={open ? 'text' : 'outlined'}>Open group →</Button>
        <IconButton aria-label={'Pin ' + group.name} aria-pressed={pinned}
          onClick={onTogglePin} sx={{ ml: 'auto', width: 44, height: 44 }} color={pinned ? 'primary' : 'default'}>
          {pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}
        </IconButton>
      </CardActions>
    </Card>
  )
}

function Status({ overview }: { overview: GroupOverview }) {
  const { check_in: checkIn, member_count: members } = overview
  if (!checkIn.period) {
    return (
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <HotelIcon color="disabled" fontSize="small" />
          <Typography>No check-in expected today</Typography>
        </Stack>
        <Typography color="text.secondary">{count(members, 'member')}</Typography>
      </Stack>
    )
  }
  const when = periodNameOf(checkIn.period, overview.time_zone)
  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        {checkIn.credited
          ? <CheckCircleIcon fontSize="small" sx={{ color: 'sprout.main' }} />
          : <RadioButtonUncheckedIcon color="disabled" fontSize="small" />}
        <Typography>{checkIn.credited ? `You checked in ${when}` : `Not checked in ${when}`}</Typography>
      </Stack>
      {checkIn.eligible > 0 ? (
        <>
          <LinearProgress variant="determinate" color="secondary" aria-hidden="true"
            value={(100 * checkIn.credited_count) / checkIn.eligible} sx={{ height: 8, borderRadius: 4 }} />
          <Typography color="text.secondary">{checkIn.credited_count} of {checkIn.eligible} checked in</Typography>
        </>
      ) : <Typography color="text.secondary">Nobody is expected {when} yet</Typography>}
    </Stack>
  )
}
