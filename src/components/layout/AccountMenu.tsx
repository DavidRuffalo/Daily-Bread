import { useState } from 'react'
import { Link } from 'react-router'
import AccountCircleIcon from '@mui/icons-material/AccountCircle'
import LogoutIcon from '@mui/icons-material/Logout'
import PersonIcon from '@mui/icons-material/Person'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'

type Props = {
  email?: string
  onSignOut: () => void
  signingOut: boolean
}

// Top-right account menu: who is signed in, Account, and Sign out.
export default function AccountMenu({ email, onSignOut, signingOut }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const close = () => setAnchor(null)

  return (
    <>
      <IconButton
        aria-label="Account menu"
        aria-controls={anchor ? 'account-menu' : undefined}
        aria-haspopup="true"
        aria-expanded={anchor ? 'true' : undefined}
        onClick={(event) => setAnchor(event.currentTarget)}
        color="primary"
      >
        <AccountCircleIcon fontSize="large" />
      </IconButton>
      <Menu
        id="account-menu"
        anchorEl={anchor}
        open={anchor !== null}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1, maxWidth: 260 }}>
          Signed in as {email}
        </Typography>
        <Divider />
        <MenuItem component={Link} to="/account" onClick={close}>
          <ListItemIcon><PersonIcon fontSize="small" /></ListItemIcon>
          Account
        </MenuItem>
        <MenuItem onClick={() => { close(); onSignOut() }} disabled={signingOut}>
          <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
          {signingOut ? 'Signing out...' : 'Sign out'}
        </MenuItem>
      </Menu>
    </>
  )
}
