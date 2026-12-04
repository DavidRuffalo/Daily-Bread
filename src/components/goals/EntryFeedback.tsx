// What a saved record did: the record itself, the check-in, any target reached,
// and the choice to say something about it to the group.
import CampaignIcon from '@mui/icons-material/Celebration'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalItem } from '../../lib/api/types.ts'
import { goalAccent } from '../../lib/page/goals.ts'
import { stamp } from '../motion/animations.ts'
import { useGoalActions } from './actions.ts'
import type { Feedback } from './useGoalEntry.ts'

export default function EntryFeedback({ goal, feedback, onDismiss }: {
  goal: GoalItem
  feedback: Feedback
  onDismiss: () => void
}) {
  const actions = useGoalActions()
  const { recorded, response } = feedback
  const reached = recorded?.reached ?? []
  const color = goalAccent(goal)

  return (
    <Stack spacing={1} data-feedback>
      {reached.map((item) => (
        <Stack key={item.id} direction="row" spacing={1} sx={(theme) => ({
          alignItems: 'center', bgcolor: 'campaign.main', color: 'campaign.contrastText', borderRadius: 1, p: 1.5,
          animation: `${stamp} ${theme.motion.celebrate}ms ease-out`,
        })}>
          <CampaignIcon />
          <Typography sx={{ fontWeight: 800 }}>{item.name} reached its target!</Typography>
        </Stack>
      ))}
      <Alert severity="success" onClose={onDismiss}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>{feedback.message}</Typography>
        {recorded?.credit === 'counted' && <Typography variant="body2">Counted as your check-in.</Typography>}
        {recorded?.credit === 'needs_answer' && (
          <Typography variant="body2">Today’s check-in question still needs your answer.</Typography>
        )}
        {(response || recorded?.credit === 'needs_answer') && (
          <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', mt: 0.5 }}>
            {recorded?.credit === 'needs_answer' && (
              <Button variant="outlined" color="inherit" onClick={actions.answerCheckIn} sx={{ minHeight: 44 }}>
                Answer it
              </Button>
            )}
            {response && (
              <Button variant="outlined" color={color} onClick={() => actions.share(response)} sx={{ minHeight: 44 }}>
                Also post to community
              </Button>
            )}
          </Stack>
        )}
      </Alert>
    </Stack>
  )
}
