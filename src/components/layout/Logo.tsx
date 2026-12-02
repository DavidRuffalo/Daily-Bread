import BakeryDiningIcon from '@mui/icons-material/BakeryDining'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'

// Placeholder logo: an MUI icon and the app name, until a real logo exists.
export default function Logo({ size = 'medium' }: { size?: 'medium' | 'large' }) {
  const large = size === 'large'
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: 'primary.main' }}>
      <BakeryDiningIcon fontSize={large ? 'large' : 'medium'} aria-hidden />
      <Typography component="span" variant={large ? 'h5' : 'h6'} sx={{ fontWeight: 700 }}>
        Daily Bread
      </Typography>
    </Stack>
  )
}
