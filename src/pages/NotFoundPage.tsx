import { Link } from 'react-router'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'

export default function NotFoundPage({ signedIn }: { signedIn: boolean }) {
  return (
    <Stack spacing={2}>
      <h1>Page not found</h1>
      <p>This page doesn't exist. Check the link, or start again from the home page.</p>
      <Button component={Link} to={signedIn ? '/' : '/sign-in'} variant="contained" sx={{ alignSelf: 'flex-start' }}>
        {signedIn ? 'Go to My groups' : 'Go to Sign in'}
      </Button>
    </Stack>
  )
}
