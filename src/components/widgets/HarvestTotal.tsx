// A cumulative total. Misses never take anything away from it.
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import Basket from '../viz/Basket.tsx'
import SeedJar from '../viz/SeedJar.tsx'

type Props = { title: string; total: number; unit: string; picture: 'jar' | 'basket'; empty: string }

export default function HarvestTotal({ title, total, unit, picture, empty }: Props) {
  const art = picture === 'jar' ? <SeedJar total={total} /> : <Basket total={total} />
  const words = (
    <Box sx={{ textAlign: picture === 'jar' ? 'left' : 'center' }}>
      <Typography sx={{ fontSize: '2.25rem', fontWeight: 800, lineHeight: 1.1 }}>{total}</Typography>
      <Typography variant="body2">{total === 0 ? empty : `${unit}, all time`}</Typography>
    </Box>
  )
  return (
    <Stack spacing={1}>
      <Typography component="h3" variant="subtitle2" sx={{ fontWeight: 700 }}>{title}</Typography>
      {picture === 'jar'
        ? <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>{art}{words}</Stack>
        : <Stack sx={{ alignItems: 'center' }}>{art}{words}</Stack>}
    </Stack>
  )
}
