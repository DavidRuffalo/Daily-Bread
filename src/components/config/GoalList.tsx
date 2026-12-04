// The goals of a group being set up or managed: order, the one featured, and a
// way into each.
import ArrowDownward from '@mui/icons-material/ArrowDownward'
import ArrowUpward from '@mui/icons-material/ArrowUpward'
import Delete from '@mui/icons-material/DeleteOutlined'
import Edit from '@mui/icons-material/Edit'
import Star from '@mui/icons-material/Star'
import StarBorder from '@mui/icons-material/StarBorder'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalAccent } from '../../lib/page/goals.ts'
import { accentIcons } from '../goals/methodIcons.ts'

export type ListedGoal = { id: string; name: string; summary: string; accent: GoalAccent }

type Props = {
  goals: ListedGoal[]
  featured: string | null
  busy?: boolean
  removeLabel: string
  onMove: (id: string, by: -1 | 1) => void
  onFeature: (id: string | null) => void
  onEdit: (id: string) => void
  onRemove: (id: string) => void
}

export default function GoalList({ goals, featured, busy, removeLabel, onMove, onFeature, onEdit, onRemove }: Props) {
  if (!goals.length) {
    return <Typography color="text.secondary">No shared goals or campaigns yet. A group works fine without them.</Typography>
  }
  return (
    <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {goals.map((goal, index) => {
        const Icon = accentIcons[goal.accent]
        const starred = goal.id === featured
        const button = (label: string, icon: typeof Edit, act: () => void, disabled = false) => {
          const Picture = icon
          return (
            <IconButton aria-label={`${label} ${goal.name}`} title={label} onClick={act} disabled={busy || disabled}
              sx={{ width: 44, height: 44 }}>
              <Picture />
            </IconButton>
          )
        }
        return (
          <Stack component="li" key={goal.id} data-listed={goal.id} direction="row" useFlexGap spacing={1}
            sx={{ alignItems: 'center', flexWrap: 'wrap', border: 1, borderColor: 'divider', borderLeft: 5, borderLeftColor: `${goal.accent}.main`, borderRadius: 1, p: 1 }}>
            <Box aria-hidden="true" sx={{ color: `${goal.accent}.main`, display: 'flex' }}><Icon /></Box>
            <Box sx={{ flex: '1 1 140px', minWidth: 0 }}>
              <Typography sx={{ fontWeight: 700 }}>{goal.name}</Typography>
              <Typography variant="body2" color="text.secondary">{goal.summary}{starred ? ' · Featured' : ''}</Typography>
            </Box>
            <Stack direction="row">
              {button('Move up', ArrowUpward, () => onMove(goal.id, -1), index === 0)}
              {button('Move down', ArrowDownward, () => onMove(goal.id, 1), index === goals.length - 1)}
              {button(starred ? 'Stop featuring' : 'Feature', starred ? Star : StarBorder, () => onFeature(starred ? null : goal.id))}
              {button('Edit', Edit, () => onEdit(goal.id))}
              {button(removeLabel, Delete, () => onRemove(goal.id))}
            </Stack>
          </Stack>
        )
      })}
    </Stack>
  )
}
