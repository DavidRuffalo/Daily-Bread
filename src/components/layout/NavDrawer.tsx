import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import HomeIcon from '@mui/icons-material/Home'
import TodayOutlinedIcon from '@mui/icons-material/TodayOutlined'
import Avatar from '@mui/material/Avatar'
import Divider from '@mui/material/Divider'
import Drawer from '@mui/material/Drawer'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import ListSubheader from '@mui/material/ListSubheader'
import Toolbar from '@mui/material/Toolbar'
import Tooltip from '@mui/material/Tooltip'
import { useGroups } from '../../context/GroupsContext'

const drawerWidth = 240
const collapsedDrawerWidth = 72

type Props = {
  // Desktop: always visible, collapsed or expanded.
  // Phone: hidden until opened, over a darkened background.
  variant: 'desktop' | 'phone'
  expanded: boolean
  onClose: () => void
}

// Left navigation: Today, My groups, then each of your groups. Future features
// (message board, prayer board, communities) get added here.
export default function NavDrawer({ variant, expanded, onClose }: Props) {
  if (variant === 'phone') {
    return (
      <Drawer
        variant="temporary"
        open={expanded}
        onClose={onClose}
        ModalProps={{ keepMounted: true }}
        sx={{ '& .MuiDrawer-paper': { width: drawerWidth } }}
      >
        <Toolbar />
        <NavItems expanded onNavigate={onClose} />
      </Drawer>
    )
  }

  const width = expanded ? drawerWidth : collapsedDrawerWidth
  return (
    <Drawer
      variant="permanent"
      sx={{
        width,
        flexShrink: 0,
        whiteSpace: 'nowrap',
        '& .MuiDrawer-paper': {
          width,
          overflowX: 'hidden',
          boxSizing: 'border-box',
          transition: (theme) => theme.transitions.create('width', {
            duration: theme.transitions.duration.shorter,
          }),
        },
      }}
    >
      <Toolbar />
      <NavItems expanded={expanded} />
    </Drawer>
  )
}

function NavItems({ expanded, onNavigate }: { expanded: boolean; onNavigate?: () => void }) {
  const { groups } = useGroups()
  return (
    <List component="nav" aria-label="Main">
      <NavItem to="/today" label="Today" icon={<TodayOutlinedIcon />} expanded={expanded} onNavigate={onNavigate} />
      <NavItem to="/" end label="My groups" icon={<HomeIcon />} expanded={expanded} onNavigate={onNavigate} />
      {groups.length > 0 && (expanded
        ? <ListSubheader sx={{ lineHeight: '36px' }}>Your groups</ListSubheader>
        : <Divider sx={{ my: 1 }} />)}
      {groups.map((group) => (
        <NavItem
          key={group.id}
          to={`/groups/${group.id}`}
          label={group.name}
          icon={(
            <Avatar sx={{ width: 30, height: 30, fontSize: 13, bgcolor: 'secondary.main' }}>
              {initials(group.name)}
            </Avatar>
          )}
          expanded={expanded}
          onNavigate={onNavigate}
        />
      ))}
    </List>
  )
}

type NavItemProps = {
  to: string
  end?: boolean
  label: string
  icon: ReactNode
  expanded: boolean
  onNavigate?: () => void
}

function NavItem({ to, end, label, icon, expanded, onNavigate }: NavItemProps) {
  return (
    <Tooltip title={expanded ? '' : label} placement="right">
      <ListItemButton
        component={NavLink}
        to={to}
        end={end}
        onClick={onNavigate}
        aria-label={expanded ? undefined : label}
        sx={{
          minHeight: 48,
          mx: 1,
          borderRadius: 2,
          justifyContent: expanded ? 'flex-start' : 'center',
          '&.active': { bgcolor: 'action.selected' },
        }}
      >
        <ListItemIcon sx={{ minWidth: 0, mr: expanded ? 2 : 0, justifyContent: 'center', color: 'primary.main' }}>
          {icon}
        </ListItemIcon>
        {expanded && <ListItemText primary={label} slotProps={{ primary: { noWrap: true } }} />}
      </ListItemButton>
    </Tooltip>
  )
}

// Up to two initials for a group with no icon, e.g. "Smoke A" -> "SA".
function initials(name: string): string {
  const letters = name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0] ?? '')
  return letters.join('').toUpperCase() || '?'
}
