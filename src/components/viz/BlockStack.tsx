// An amount as a stack of equal blocks, each worth a round number, built up from
// the bottom row.
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { blockSize } from '../../lib/page/chart.ts'
import { formatNumber, type GoalAccent } from '../../lib/page/goals.ts'
import { drop } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'

export default function BlockStack({ total, color }: { total: number; color: GoalAccent }) {
  const each = blockSize(total)
  const blocks = Math.floor(total / each + 1e-9)
  const before = useInitial(blocks)
  return (
    <Box>
      <Box aria-hidden="true" sx={{ display: 'flex', flexWrap: 'wrap-reverse', gap: '3px', width: 10 * 15 - 3, maxWidth: '100%', minHeight: 12 }}>
        {Array.from({ length: blocks }, (_, index) => (
          <Box key={`${each}-${index}`} sx={{
            width: 12, height: 12, borderRadius: '3px', bgcolor: `${color}.main`,
            animation: index >= before ? `${drop} 500ms ease-out both` : 'none',
          }} />
        ))}
      </Box>
      {blocks > 0 && (
        <Typography variant="caption" color="text.secondary">One block = {formatNumber(each)}</Typography>
      )}
    </Box>
  )
}
