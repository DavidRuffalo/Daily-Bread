// The three kinds of shared thing a group can work toward.
import Add from '@mui/icons-material/Add'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalVariant } from '../../lib/config/goalDraft.ts'

export default function AddGoalButtons({ canSprint, onAdd }: { canSprint: boolean; onAdd: (variant: GoalVariant) => void }) {
  const button = (variant: GoalVariant, label: string, disabled = false) => (
    <Button variant="outlined" color={variant === 'shared' ? 'primary' : 'campaign'} startIcon={<Add />}
      disabled={disabled} onClick={() => onAdd(variant)} sx={{ minHeight: 44 }}>
      {label}
    </Button>
  )
  return (
    <Stack spacing={0.75}>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
        {button('shared', 'Add goal')}
        {button('sprint', 'Add sprint', !canSprint)}
        {button('challenge', 'Add challenge')}
      </Stack>
      <Typography variant="body2" color="text.secondary">
        A sprint is a short push on a goal you already have{canSprint ? '' : ' (add a check-off or add-up goal first)'}.
        A challenge stands on its own.
      </Typography>
    </Stack>
  )
}
