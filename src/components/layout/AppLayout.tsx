import { useEffect, useRef, useState, type ReactNode } from 'react'
import { matchPath, useLocation } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Toolbar from '@mui/material/Toolbar'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import NavDrawer from './NavDrawer'
import TopBar from './TopBar'

type Props = {
  children: ReactNode
  email?: string
  onSignOut: () => void
  signingOut: boolean
  logoutError: string
}

// Shell for signed-in pages: top bar, left drawer, and full-width content.
export default function AppLayout({ children, email, onSignOut, signingOut, logoutError }: Props) {
  const theme = useTheme()
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'))
  const [desktopExpanded, setDesktopExpanded] = useState(false)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const title = usePageTitle()
  const main = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  const firstRender = useRef(true)

  // Move keyboard focus to the new page's content when the page changes (#19).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    main.current?.focus()
  }, [pathname])

  const menuLabel = isDesktop
    ? (desktopExpanded ? 'Collapse navigation' : 'Expand navigation')
    : (phoneOpen ? 'Close navigation' : 'Open navigation')

  return (
    <Box sx={{ display: 'flex' }}>
      <TopBar
        title={title}
        menuLabel={menuLabel}
        onMenuClick={() => (isDesktop ? setDesktopExpanded((open) => !open) : setPhoneOpen((open) => !open))}
        email={email}
        onSignOut={onSignOut}
        signingOut={signingOut}
      />
      {isDesktop
        ? <NavDrawer variant="desktop" expanded={desktopExpanded} onClose={() => setDesktopExpanded(false)} />
        : <NavDrawer variant="phone" expanded={phoneOpen} onClose={() => setPhoneOpen(false)} />}
      <Box
        component="main"
        ref={main}
        tabIndex={-1}
        sx={{ flexGrow: 1, minWidth: 0, px: { xs: 2, sm: 3 }, py: 3, outline: 'none' }}
      >
        <Toolbar />
        <Box sx={{ maxWidth: 1400, mx: 'auto' }}>
          {logoutError && <Alert severity="error" sx={{ mb: 2 }}>{logoutError}</Alert>}
          {children}
        </Box>
      </Box>
    </Box>
  )
}

// A group's own header carries its name, so the bar names the kind of page.
function usePageTitle(): string {
  const { pathname } = useLocation()
  if (pathname === '/') return 'My groups'
  if (pathname === '/today') return 'Today'
  if (pathname === '/account') return 'Account'
  if (pathname === '/groups/new') return 'Create a group'
  if (matchPath('/groups/:groupId', pathname)) return 'Group'
  if (matchPath('/groups/:groupId/manage', pathname)) return 'Manage group'
  if (matchPath('/groups/:groupId/goals/new', pathname)) return 'Add goal'
  if (matchPath('/groups/:groupId/goals/:goalId/edit', pathname)) return 'Edit goal'
  if (matchPath('/groups/:groupId/history', pathname)) return 'Check-in history'
  if (matchPath('/groups/:groupId/goals/archive', pathname)) return 'Past goals'
  if (matchPath('/groups/:groupId/goals/:goalId', pathname)) return 'Goal'
  return 'Daily Bread'
}
