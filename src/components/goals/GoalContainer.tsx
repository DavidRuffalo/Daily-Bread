// One goal or campaign: what it is, its single way of recording, its shared
// target, and its selected widgets. Read-only when the viewer may not record.
import { useState } from 'react'
import ChevronRight from '@mui/icons-material/ChevronRight'
import Edit from '@mui/icons-material/Edit'
import ExpandLess from '@mui/icons-material/ExpandLess'
import ExpandMore from '@mui/icons-material/ExpandMore'
import Star from '@mui/icons-material/Star'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Chip from '@mui/material/Chip'
import Collapse from '@mui/material/Collapse'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { Link } from 'react-router'
import type { GoalItem, LocalDate } from '../../lib/api/types.ts'
import { displayName, formatDate, localDateOf } from '../../lib/page/format.ts'
import {
  creatorLabel, deadlineText, goalAccent, goalElementId, kindLabel, methodLabels, ownStatus, participationLabels,
  periodTitle, rhythmLabels,
} from '../../lib/page/goals.ts'
import GoalWidgetGrid from '../widgets/goalRender.tsx'
import { useGoalActions } from './actions.ts'
import GoalActionArea from './GoalActionArea.tsx'
import GoalMilestone from './GoalMilestone.tsx'
import { accentIcons } from './methodIcons.ts'
import RecordList from './RecordList.tsx'
import TargetPicker from './TargetPicker.tsx'

type Props = {
  goal: GoalItem
  today: LocalDate
  zone: string
  heading?: 'h2' | 'h3'
  // Whether the goal a sprint counts from is on the same page.
  sourceHere?: boolean
  // A goal's own page lists records and history itself.
  detailed?: boolean
}

export default function GoalContainer({ goal, today, zone, heading = 'h3', sourceHere = false, detailed = false }: Props) {
  const { groupId, mode } = useGoalActions()
  const color = goalAccent(goal)
  const Icon = accentIcons[color]
  const linked = goal.kind === 'linked_campaign'
  const both = !!goal.me?.period && !!goal.collective
  const rhythm = goal.rhythm
  const creator = creatorLabel(goal)
  const deadline = goal.archived_at ? null : deadlineText(goal, today)
  const titleId = `${goalElementId(goal.id)}-title`
  const status = goal.method === 'complete' && (rhythm === 'weekly' || rhythm === 'every_30_days' || goal.me?.state === 'not_met')
    ? ownStatus(goal) : goal.me?.state === 'not_met' ? ownStatus(goal) : null

  const chips = [
    methodLabels[goal.method],
    rhythmLabels[(rhythm ?? goal.collective_rhythm)!],
    goal.scope === 'shared' && goal.kind === 'goal' ? participationLabels[goal.participation] : null,
    goal.personalized ? 'Own targets' : null,
    deadline,
  ].filter((chip): chip is string => !!chip)

  return (
    <Card variant="outlined" component="article" id={goalElementId(goal.id)} tabIndex={-1} aria-labelledby={titleId}
      data-goal={goal.id} data-accent={color}
      sx={{ borderTop: 5, borderTopColor: `${color}.main`, scrollMarginTop: 80, '&:focus-visible': { outline: '3px solid', outlineColor: 'primary.main' } }}>
      <CardContent sx={{ p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
            <Box aria-hidden="true" sx={{
              width: 48, height: 48, flexShrink: 0, borderRadius: linked || goal.kind !== 'goal' ? '50%' : 1,
              display: 'grid', placeItems: 'center', bgcolor: `${color}.soft`, color: `${color}.main`,
            }}>
              <Icon />
            </Box>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Stack direction="row" useFlexGap spacing={0.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography variant="overline" sx={{ lineHeight: 1.5, fontWeight: 800, color: `${color}.main` }}>
                  {kindLabel(goal)}{creator && goal.scope === 'personal' ? ` · ${creator}` : ''}
                </Typography>
                {goal.featured && <Star aria-label="Featured" role="img" sx={{ fontSize: 18, color: `${color}.main` }} />}
              </Stack>
              <Typography component={heading} variant="h6" id={titleId} sx={{ fontWeight: 800, lineHeight: 1.25 }}>
                {goal.name}
              </Typography>
              <Stack direction="row" useFlexGap spacing={0.75} sx={{ flexWrap: 'wrap', mt: 0.75 }}>
                {chips.map((chip) => <Chip key={chip} size="small" variant="outlined" label={chip} />)}
                {goal.archived_at && (
                  <Chip size="small" label={`Archived ${formatDate(localDateOf(goal.archived_at, zone), { month: 'short', day: 'numeric' })}`} />
                )}
              </Stack>
            </Box>
          </Stack>

          <Box sx={{ containerType: 'inline-size', containerName: 'goal' }}>
            <Box sx={{
              display: 'grid', gap: 2.5, alignItems: 'start', gridTemplateColumns: 'minmax(0, 1fr)',
              ...(!linked && goal.collective && { '@container goal (min-width: 600px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } }),
            }}>
              {!linked && (
                <Stack spacing={1}>
                  {both && <Typography variant="overline" sx={{ fontWeight: 800 }}>
                    {goal.creator && !goal.creator.is_you ? `${displayName(goal.creator.display_name)}’s part` : 'Your part'}
                  </Typography>}
                  {goal.me?.period && (rhythm === 'weekly' || rhythm === 'every_30_days') && (
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{periodTitle(rhythm, goal.me.period, zone)}</Typography>
                  )}
                  <GoalActionArea goal={goal} today={today} zone={zone} />
                  {status && <Typography variant="body2" sx={{ textAlign: 'center' }}>{status}</Typography>}
                  {goal.me?.partial && rhythm !== 'one_time' && !goal.archived_at && (
                    <Typography variant="body2" color="text.secondary">
                      This first period started partway through: records count, and missing the target doesn’t break a streak.
                    </Typography>
                  )}
                </Stack>
              )}
              {goal.collective && (
                <GoalMilestone goal={goal} collective={goal.collective} today={today} zone={zone} sourceHere={sourceHere} />
              )}
            </Box>
          </Box>

          {!linked && !goal.archived_at && <TargetPicker goal={goal} today={today} zone={zone} />}
          {!detailed && <RecentRecords goal={goal} today={today} zone={zone} />}
          <GoalWidgetGrid goal={goal} today={today} zone={zone} heading={heading === 'h2' ? 'h3' : 'h4'} />

          {mode === 'live' && (
            <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
              {!detailed && (
                <Button component={Link} to={`/groups/${groupId}/goals/${goal.id}`} endIcon={<ChevronRight />} color={color}
                  aria-label={`Details and history for ${goal.name}`} sx={{ minHeight: 44 }}>
                  Details and history
                </Button>
              )}
              {goal.can_manage && !goal.archived_at && (
                <Button component={Link} to={`/groups/${groupId}/goals/${goal.id}/edit`} startIcon={<Edit />} color="inherit"
                  aria-label={`Edit ${goal.name}`} sx={{ minHeight: 44 }}>
                  Edit
                </Button>
              )}
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  )
}

function RecentRecords({ goal, today, zone }: { goal: GoalItem; today: LocalDate; zone: string }) {
  const [open, setOpen] = useState(false)
  const records = goal.me?.records ?? []
  if (!records.length) return null
  const whose = goal.creator && !goal.creator.is_you ? `${displayName(goal.creator.display_name)}’s` : 'Your'
  return (
    <Box>
      <Button color="inherit" onClick={() => setOpen(!open)} aria-expanded={open}
        endIcon={open ? <ExpandLess /> : <ExpandMore />} sx={{ minHeight: 44 }}>
        {whose} recent records ({records.length})
      </Button>
      <Collapse in={open} unmountOnExit>
        <RecordList goal={goal} records={records} today={today} zone={zone} />
      </Collapse>
    </Box>
  )
}
