import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import ContentCard from './ContentCard'
import Logo from './Logo'
import Placeholder from './Placeholder'

type Props = {
  children: ReactNode
  // Messages shown above the card, such as a pending invite.
  notice?: ReactNode
}

// Centers one card in the middle of the screen, under the logo.
// Used by the signed-out pages and full-screen states like loading.
export default function CenteredLayout({ children, notice }: Props) {
  const main = useRef<HTMLElement>(null)
  const { pathname } = useLocation()

  useLayoutEffect(() => {
    main.current?.focus()
  }, [pathname])

  return (
    <Box
      component="main"
      ref={main}
      tabIndex={-1}
      sx={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', py: 4 }}
    >
      <Container maxWidth="xs">
        <Stack spacing={2}>
          <Stack spacing={0.5} sx={{ alignItems: 'center' }}>
            <Logo size="large" />
            <Typography>
              <Placeholder>Stay consistent, together.</Placeholder>
            </Typography>
          </Stack>
          {notice}
          <ContentCard>{children}</ContentCard>
        </Stack>
      </Container>
    </Box>
  )
}
