// A goal's shared target, as the milestone every collective goal and campaign
// carries, with the viewer's part in it.
import Link from '@mui/icons-material/Link'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { Link as RouteLink } from 'react-router'
import type { GoalCollective, GoalItem, LocalDate } from '../../lib/api/types.ts'
import { formatDate, localDateOf } from '../../lib/page/format.ts'
import { deadlineText, goalAccent, goalElementId, pendingTargetText, periodRange, totalOf } from '../../lib/page/goals.ts'
import { goTo } from '../group/actions.ts'
import Milestone from '../viz/Milestone.tsx'
import { useGoalActions } from './actions.ts'

type Props = {
  goal: GoalItem
  collective: GoalCollective
  today: LocalDate
  zone: string
  // Whether the goal a sprint counts from is on the same page.
  sourceHere: boolean
}

function title(goal: GoalItem): string {
  switch (goal.collective_rhythm) {
    case 'daily': return 'Together today'
    case 'weekly': return 'Together this week'
    case 'every_30_days': return 'Together this 30-day cycle'
    default: return goal.kind === 'linked_campaign' ? 'Sprint target'
      : goal.kind === 'independent_campaign' ? 'Challenge target' : 'Together'
  }
}

function note(goal: GoalItem, collective: GoalCollective, today: LocalDate, zone: string): string | null {
  const day = (instant: string) => formatDate(localDateOf(instant, zone), { month: 'short', day: 'numeric' })
  if (goal.collective_rhythm === 'one_time') {
    if (collective.achieved_at) return `Reached on ${day(collective.achieved_at)}.`
    return deadlineText(goal, today)
  }
  const range = periodRange(collective.period, zone)
  return collective.partial ? `${range}. A first period that started partway through.` : range
}

export default function GoalMilestone({ goal, collective, today, zone, sourceHere }: Props) {
  const { groupId } = useGoalActions()
  const source = goal.source
  const mine = collective.my_contribution
  const notStarted = goal.kind === 'linked_campaign' && collective.total === 0 && collective.state === 'open'

  return (
    <Stack spacing={1}>
      <Milestone total={collective.total} target={collective.target} unit={goal.unit}
        achieved={collective.state === 'achieved'} closed={collective.state === 'closed' || !!goal.archived_at}
        title={title(goal)} note={note(goal, collective, today, zone)} color={goalAccent(goal)} />
      {collective.pending_target && (
        <Typography variant="body2">{pendingTargetText(goal, collective.pending_target, today, zone)}</Typography>
      )}
      {/* Without an individual part, the action beside this already says it. */}
      {(!!goal.me?.period || goal.kind === 'linked_campaign' || goal.method === 'complete') && (
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          Your contribution: {totalOf(mine, goal.unit)}
        </Typography>
      )}
      {source && (
        <Stack spacing={0.5} sx={{ alignItems: 'flex-start' }}>
          <Typography variant="body2">
            Counts from <strong>{source.name}</strong>. Record it there once and it adds here too.
            {notStarted && ' Only records made since this sprint began count.'}
          </Typography>
          {!goal.archived_at && (sourceHere ? (
            <Button variant="outlined" color="campaign" startIcon={<Link />} sx={{ minHeight: 44 }}
              onClick={() => goTo(goalElementId(source.id))}>
              Go to {source.name}
            </Button>
          ) : (
            <Button component={RouteLink} to={`/groups/${groupId}/goals/${source.id}`} variant="outlined"
              color="campaign" startIcon={<Link />} sx={{ minHeight: 44 }}>
              Open {source.name}
            </Button>
          ))}
        </Stack>
      )}
    </Stack>
  )
}
