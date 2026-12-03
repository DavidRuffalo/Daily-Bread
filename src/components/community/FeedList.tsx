// The feed, newest first, under a heading for each day in the group's zone so
// today's conversation is set apart from earlier ones.
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { FeedItem as Item } from '../../lib/api/types.ts'
import { groupByDay } from '../../lib/page/feed.ts'
import { dayLabel } from '../../lib/page/format.ts'
import { useInitial } from '../motion/useInitial.ts'
import FeedItem from './FeedItem.tsx'
import { useCommunity } from './context.ts'

export default function FeedList({ items }: { items: Item[] }) {
  const { zone, today } = useCommunity()
  // What was here when the feed appeared; anything newer may make an entrance.
  const first = useInitial(new Set(items.map((item) => item.id)))
  const newest = useInitial(items[0]?.created_at ?? '')
  return (
    <Stack spacing={2}>
      {groupByDay(items, zone).map((day) => (
        <Stack component="section" key={day.date} spacing={1.5} aria-labelledby={`day-${day.date}`}>
          <Typography component="h3" variant="overline" id={`day-${day.date}`} sx={{ fontWeight: 800, color: 'text.secondary' }}>
            {dayLabel(day.date, today)}
          </Typography>
          {day.items.map((item) => (
            <FeedItem key={item.id} item={item} isNew={!first.has(item.id) && item.created_at > newest} />
          ))}
        </Stack>
      ))}
    </Stack>
  )
}
