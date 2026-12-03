import { Link } from 'react-router'
import MenuIcon from '@mui/icons-material/Menu'
import AppBar from '@mui/material/AppBar'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Toolbar from '@mui/material/Toolbar'
import Typography from '@mui/material/Typography'
import AccountMenu from './AccountMenu'
import Logo from './Logo'

type Props = {
  title: string
  menuLabel: string
  onMenuClick: () => void
  email?: string
  onSignOut: () => void
  signingOut: boolean
}

// Top bar for signed-in pages: menu button, logo, page title, account menu.
export default function TopBar({ title, menuLabel, onMenuClick, email, onSignOut, signingOut }: Props) {
  return (
    <AppBar
      id="app-top-bar"
      position="fixed"
      color="inherit"
      elevation={0}
      sx={{ borderBottom: 1, borderColor: 'divider', zIndex: (theme) => theme.zIndex.drawer + 1 }}
    >
      <Toolbar sx={{ gap: 1 }}>
        <IconButton edge="start" aria-label={menuLabel} onClick={onMenuClick}>
          <MenuIcon />
        </IconButton>
        {/* The logo is hidden on phones so the page title has room. */}
        <Box component={Link} to="/" aria-label="Daily Bread home"
          sx={{ display: { xs: 'none', sm: 'flex' }, textDecoration: 'none', mr: 2 }}>
          <Logo />
        </Box>
        <Typography component="p" variant="h6" noWrap sx={{ flexGrow: 1, minWidth: 0 }}>
          {title}
        </Typography>
        <AccountMenu email={email} onSignOut={onSignOut} signingOut={signingOut} />
      </Toolbar>
    </AppBar>
  )
}
