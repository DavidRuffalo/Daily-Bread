// One plot per member: a sprout where someone has checked in this period, a
// seed still waiting, or resting soil for someone who is not expected.
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { ParticipationWidget, Schedule } from '../../lib/api/types.ts'
import { displayName, initials } from '../../lib/page/format.ts'
import { participationSummary } from './wording.ts'
import SeedSprout from '../viz/SeedSprout.tsx'
import { useInitial } from '../motion/useInitial.ts'

type Props = { widget: ParticipationWidget; schedule: Schedule }

export default function ParticipationField({ widget, schedule }: Props) {
  const before = useInitial(widget.members.map((member) => member.credited))
  const open = widget.period_date !== null

  return (
    <Stack component="section" spacing={1} aria-labelledby="participation-heading">
      <Typography component="h3" variant="subtitle1" id="participation-heading" sx={{ fontWeight: 700 }}>
        {open ? (schedule === 'weekly' ? 'This week’s participation' : 'Today’s participation') : 'The group'}
      </Typography>
      <Typography>{participationSummary(widget, schedule)}</Typography>
      <Box component="ul" sx={{
        listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1,
        gridTemplateColumns: 'repeat(auto-fill, minmax(68px, 1fr))',
      }}>
        {widget.members.map((member, index) => {
          const stage = member.credited ? 'sprout' : open && member.expected ? 'seed' : 'dormant'
          const status = !open ? '' : member.credited ? 'Checked in' : member.expected ? 'Not yet' : 'Joins next period'
          const name = displayName(member.display_name)
          return (
            // Members arrive in a stable order and carry no id.
            <Box component="li" key={index} data-stage={stage} sx={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
              borderRadius: 1, p: 0.5, bgcolor: member.is_you ? 'background.paper' : 'transparent',
              border: 1, borderColor: member.is_you ? 'sprout.main' : 'transparent',
            }}>
              <SeedSprout size={60} stage={stage} grow={member.credited && before[index] === false} />
              <Box aria-hidden="true" sx={{
                width: 26, height: 26, mt: -0.5, mb: 0.5, borderRadius: '50%', display: 'grid', placeItems: 'center',
                fontSize: 11, fontWeight: 700,
                bgcolor: member.credited ? 'sprout.main' : 'neutral.soft',
                color: member.credited ? 'sprout.contrastText' : 'text.primary',
              }}>{initials(member.display_name)}</Box>
              <Typography variant="body2" sx={{ fontWeight: member.is_you ? 700 : 500, lineHeight: 1.3 }}>
                {name}{member.is_you && ' (you)'}
              </Typography>
              {status && <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.3 }}>{status}</Typography>}
            </Box>
          )
        })}
      </Box>
    </Stack>
  )
}
