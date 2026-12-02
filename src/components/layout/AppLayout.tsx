import { useEffect, useRef, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import Stack from '@mui/material/Stack'
import Logo from './Logo'

type Props = {
  children: ReactNode
  onSignOut: () => void
  signingOut: boolean
  logoutError: string
}

// Shell for signed-in pages. Temporary links for now; step 3 of the redesign
// replaces them with the top bar, drawer, and account menu.
export default function AppLayout({ children, onSignOut, signingOut, logoutError }: Props) {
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

  return (
    <>
      <Container component="header" maxWidth="md" sx={{ pt: 2 }}>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Logo />
          <Stack component="nav" aria-label="Main" direction="row" spacing={1} sx={{ ml: 'auto' }}>
            <Button component={NavLink} to="/" end>My groups</Button>
            <Button component={NavLink} to="/account">Account</Button>
            <Button variant="outlined" onClick={onSignOut} disabled={signingOut}>
              {signingOut ? 'Signing out...' : 'Sign out'}
            </Button>
          </Stack>
        </Stack>
        {logoutError && <p role="alert">{logoutError}</p>}
      </Container>
      <Container component="main" maxWidth="md" ref={main} tabIndex={-1} sx={{ py: 3, outline: 'none' }}>
        {children}
      </Container>
    </>
  )
}
