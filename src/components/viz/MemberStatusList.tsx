// Each member against their own target, in roster order. This is not a ranking.
import CheckCircle from '@mui/icons-material/CheckCircle'
import HourglassEmpty from '@mui/icons-material/HourglassEmpty'
import PersonAdd from '@mui/icons-material/PersonAdd'
import RadioButtonUnchecked from '@mui/icons-material/RadioButtonUnchecked'
import Timelapse from '@mui/icons-material/Timelapse'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalWidgets, MemberStatus, Method } from '../../lib/api/types.ts'
import { displayName } from '../../lib/page/format.ts'
import { formatNumber, quantity, type GoalAccent } from '../../lib/page/goals.ts'
import { pop } from '../motion/animations.ts'
import { useInitial } from '../motion/useInitial.ts'

type Props = {
  widget: NonNullable<GoalWidgets['members_meeting_targets']>
  method: Method
  unit: string | null
  color: GoalAccent
}

function describe(member: MemberStatus, method: Method, unit: string | null): string {
  if (!member.expected && !member.met) {
    return member.actual ? `Joins next period · ${amount(member, method, unit)}` : 'Joins next period'
  }
  if (method === 'complete' && member.target === 1) {
    return member.met ? 'Done' : member.state === 'reported_incomplete' ? 'Reported not yet' : 'No report yet'
  }
  if (member.state === 'unreported') return 'No record yet'
  if (member.state === 'reported_incomplete') return 'Reported not yet'
  return amount(member, method, unit)
}

function amount(member: MemberStatus, method: Method, unit: string | null): string {
  const actual = formatNumber(member.actual ?? 0)
  if (method === 'update') return `${quantity(member.actual ?? 0, unit)}, aiming for ${formatNumber(member.target)}`
  return `${actual} of ${quantity(member.target, method === 'complete' ? 'days' : unit)}`
}

export default function MemberStatusList({ widget, method, unit, color }: Props) {
  const before = useInitial(widget.members.map((member) => member.met))
  return (
    <Stack spacing={1}>
      <Typography variant="body2" sx={{ fontWeight: 700 }}>
        {widget.eligible === 0 ? 'Nobody is expected this period, so there is nothing to compare.'
          : `${widget.met} of ${widget.eligible} met their target.`}
      </Typography>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
        {widget.members.map((member, index) => {
          const Icon = member.met ? CheckCircle : !member.expected ? PersonAdd
            : member.state === 'in_progress' ? Timelapse
            : member.state === 'reported_incomplete' ? HourglassEmpty : RadioButtonUnchecked
          const fill = method !== 'update' && member.target > 0 ? Math.min(1, (member.actual ?? 0) / member.target) : null
          return (
            <Box component="li" key={index} data-met={member.met || undefined}
              sx={{ display: 'flex', gap: 1.5, py: 0.75, borderTop: 1, borderColor: 'divider', alignItems: 'center' }}>
              <Icon aria-hidden="true" sx={{
                color: member.met ? `${color}.main` : 'neutral.main',
                animation: member.met && before[index] === false ? `${pop} 600ms ease-out` : 'none',
              }} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: member.is_you ? 800 : 600 }}>
                  {displayName(member.display_name)}{member.is_you && ' (you)'}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {member.met ? 'Met · ' : ''}{describe(member, method, unit)}
                </Typography>
                {fill !== null && member.expected && (
                  <Box aria-hidden="true" sx={{ height: 6, mt: 0.5, bgcolor: 'neutral.soft', borderRadius: '3px' }}>
                    <Box sx={{ height: '100%', width: `${fill * 100}%`, borderRadius: '3px', bgcolor: `${color}.main` }} />
                  </Box>
                )}
              </Box>
            </Box>
          )
        })}
      </Box>
      {widget.former && (
        <Typography variant="body2" color="text.secondary" data-former>
          Former members: {widget.former.met} of {widget.former.eligible} met their target.
        </Typography>
      )}
    </Stack>
  )
}
