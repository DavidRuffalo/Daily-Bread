// Who this group is: banner, icon, name, description, and members.
import { Link } from 'react-router'
import GroupIcon from '@mui/icons-material/Group'
import SettingsIcon from '@mui/icons-material/Settings'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import Chip from '@mui/material/Chip'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GroupPage } from '../../lib/api/types.ts'
import { toBannerKey, toIconKey } from '../../lib/identity.ts'
import { groupBanners, groupIcons } from '../../lib/identityAssets.ts'
import { count, formatDate } from '../../lib/page/format.ts'

type Props = { page: GroupPage; onOpenMembers: () => void }

export default function IdentityHeader({ page, onOpenMembers }: Props) {
  const { group, viewer } = page
  const Icon = groupIcons[toIconKey(group.icon_key)]
  // Dates here follow the group; say so to someone whose device does not.
  const elsewhere = Intl.DateTimeFormat().resolvedOptions().timeZone !== page.time_zone
  return (
    <Card variant="outlined" component="header">
      <Box component="img" src={groupBanners[toBannerKey(group.banner_key)]} alt=""
        sx={{ display: 'block', width: '100%', height: { xs: 112, sm: 168 }, objectFit: 'cover', objectPosition: `center ${group.banner_focus_y}%` }} />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} useFlexGap sx={{ px: { xs: 2, sm: 3 }, pb: 2.5, alignItems: { sm: 'flex-start' }, flexWrap: { sm: 'wrap' } }}>
        <Box aria-hidden="true" sx={{
          width: { xs: 64, sm: 88 }, height: { xs: 64, sm: 88 }, mt: { xs: -4, sm: -5 }, borderRadius: 4, flexShrink: 0,
          display: 'grid', placeItems: 'center', bgcolor: 'sprout.main', color: 'sprout.contrastText',
          border: 4, borderColor: 'background.paper', position: 'relative',
        }}>
          <Icon sx={{ fontSize: { xs: 32, sm: 44 } }} />
        </Box>
        <Box sx={{ flex: { sm: '1 1 240px' }, minWidth: 0, pt: { sm: 1.5 } }}>
          <Typography component="h1" variant="h4" sx={{ fontWeight: 800, fontSize: { xs: '1.6rem', sm: '2rem' }, lineHeight: 1.2 }}>
            {group.name}
          </Typography>
          {group.description && <Typography sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>{group.description}</Typography>}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {formatDate(page.today, { weekday: 'long', month: 'long', day: 'numeric' })}
            {elsewhere && ` in the group’s time zone (${page.time_zone.replaceAll('_', ' ')})`}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', pt: { sm: 1.5 } }}>
          <Chip size="small" variant="outlined" label={viewer.role === 'owner' ? 'Owner' : 'Member'}
            color={viewer.role === 'owner' ? 'primary' : 'default'} />
          <Button variant="outlined" startIcon={<GroupIcon />} onClick={onOpenMembers}
            aria-haspopup="dialog" sx={{ minHeight: 44 }}>
            {count(group.member_count, 'member')}{viewer.can_manage && ' · invite'}
          </Button>
          {viewer.can_manage && (
            <Button component={Link} to={`/groups/${group.id}/manage`} variant="contained" startIcon={<SettingsIcon />}
              sx={{ minHeight: 44 }}>
              Manage group
            </Button>
          )}
        </Stack>
      </Stack>
    </Card>
  )
}
