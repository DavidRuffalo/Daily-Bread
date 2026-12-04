// How much of the group has to make it, always said as a number of members.
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Slider from '@mui/material/Slider'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { count } from '../../lib/page/format.ts'

type Props = { label: string; value: number; members: number; onChange: (value: number) => void }

export default function ThresholdControl({ label, value, members, onChange }: Props) {
  const needed = Math.ceil((members * value) / 100)
  return (
    <Box>
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{label}: {value}%</Typography>
      <Box sx={{ px: 1 }}>
        <Slider aria-label={label} value={value} min={1} max={100} onChange={(_, next) => onChange(next as number)} />
      </Box>
      <Stack direction="row" useFlexGap spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        {[50, 75, 100].map((preset) => (
          <Button key={preset} size="small" variant={value === preset ? 'contained' : 'outlined'}
            onClick={() => onChange(preset)}>
            {preset}%
          </Button>
        ))}
        <Typography variant="body2" color="text.secondary">At least {needed} of {count(members, 'member')}</Typography>
      </Stack>
    </Box>
  )
}
