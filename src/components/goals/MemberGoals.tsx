// Another member's personal goals: a row each, opening in one step to the full
// goal, read-only.
import { useState } from 'react'
import ExpandLess from '@mui/icons-material/ExpandLess'
import ExpandMore from '@mui/icons-material/ExpandMore'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Card from '@mui/material/Card'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalItem, LocalDate } from '../../lib/api/types.ts'
import type { MemberGoals as Member } from '../../lib/page/compose.ts'
import { displayName } from '../../lib/page/format.ts'
import { goalAccent, goalSummary } from '../../lib/page/goals.ts'
import GoalContainer from './GoalContainer.tsx'
import { accentIcons } from './methodIcons.ts'

export default function MemberGoals({ member, today, zone }: { member: Member; today: LocalDate; zone: string }) {
  const name = displayName(member.creator.display_name)
  return (
    <Stack component="section" spacing={1} aria-label={`${name}’s goals`}>
      <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 700 }}>{name}’s goals</Typography>
      {member.goals.map((goal) => <Row key={goal.id} goal={goal} name={name} today={today} zone={zone} />)}
    </Stack>
  )
}

function Row({ goal, name, today, zone }: { goal: GoalItem; name: string; today: LocalDate; zone: string }) {
  const [open, setOpen] = useState(false)
  const color = goalAccent(goal)
  const Icon = accentIcons[color]
  return (
    <Stack spacing={1}>
      <Card variant="outlined">
        <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} focusRipple
          sx={{ width: '100%', textAlign: 'left', gap: 1.5, p: 1.5, minHeight: 64, justifyContent: 'flex-start',
            '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: -3 } }}>
          <Box aria-hidden="true" sx={{ width: 40, height: 40, borderRadius: 1, display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: `${color}.soft`, color: `${color}.main` }}>
            <Icon />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="span" sx={{ display: 'block', fontWeight: 700 }}>{goal.name}</Typography>
            <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
              {name} · {goalSummary(goal)}
            </Typography>
          </Box>
          {open ? <ExpandLess aria-hidden="true" /> : <ExpandMore aria-hidden="true" />}
        </ButtonBase>
      </Card>
      {open && <GoalContainer goal={goal} today={today} zone={zone} heading="h3" />}
    </Stack>
  )
}
