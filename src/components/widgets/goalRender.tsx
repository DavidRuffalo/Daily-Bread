// Maps each selected goal widget to its component. Each looks like what it
// measures: a calendar, a chain, a stack, a ring, a list, a line.
import type { ReactNode } from 'react'
import Groups from '@mui/icons-material/Groups'
import Person from '@mui/icons-material/Person'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GoalItem, LocalDate } from '../../lib/api/types.ts'
import { goalWidgetKeys, type GoalWidgetKey } from '../../lib/config/compatibility.ts'
import { percent } from '../../lib/page/chart.ts'
import { count, displayName, localDateOf } from '../../lib/page/format.ts'
import { formatNumber, goalAccent, totalOf, type GoalAccent } from '../../lib/page/goals.ts'
import BlockStack from '../viz/BlockStack.tsx'
import BreakdownBars from '../viz/BreakdownBars.tsx'
import CalendarGrid from '../viz/CalendarGrid.tsx'
import LineChart from '../viz/LineChart.tsx'
import MemberStatusList from '../viz/MemberStatusList.tsx'
import MilestoneChart from '../viz/MilestoneChart.tsx'
import PeriodBars from '../viz/PeriodBars.tsx'
import ProgressRing from '../viz/ProgressRing.tsx'
import StreakChain from '../viz/StreakChain.tsx'
import Tally from '../viz/Tally.tsx'
import { goalStreakUnit, groupStreakStatus, personalStreakStatus } from './goalWording.ts'
import { goalWidgetInfo } from './registry.ts'
import TileGrid from './TileGrid.tsx'

type Context = { goal: GoalItem; today: LocalDate; zone: string; color: GoalAccent }

function Streak({ links, longest, rhythm, status, open, color }: {
  links: number; longest: number; rhythm: GoalItem['rhythm']; status: string; open: boolean; color: GoalAccent
}) {
  return (
    <Stack spacing={0.5}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
        <Typography component="span" sx={{ fontSize: '2.25rem', fontWeight: 800, lineHeight: 1.1, color: `${color}.main` }}>
          {links}
        </Typography>
        <Typography component="span">{goalStreakUnit(rhythm, links)} in a row</Typography>
      </Stack>
      <StreakChain links={links} open={open} color={color} />
      <Typography variant="body2">{status}</Typography>
      <Typography variant="body2" color="text.secondary">Longest: {longest} {goalStreakUnit(rhythm, longest)}</Typography>
    </Stack>
  )
}

// Counted work: strokes for completions, blocks for amounts.
function Total({ total, unit, color, complete }: { total: number; unit: string | null; color: GoalAccent; complete: boolean }) {
  return (
    <Stack spacing={1}>
      <Stack direction="row" useFlexGap spacing={1} sx={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
        <Typography component="span" sx={{ fontSize: '2.25rem', fontWeight: 800, lineHeight: 1.1 }}>{formatNumber(total)}</Typography>
        <Typography component="span">{complete ? (total === 1 ? 'completion' : 'completions') : unit}</Typography>
      </Stack>
      {complete ? <Tally total={total} color={color} /> : <BlockStack total={total} color={color} />}
      {total === 0 && <Typography variant="body2">Your first record starts the count.</Typography>}
    </Stack>
  )
}

function body(key: GoalWidgetKey, { goal, today, zone, color }: Context): ReactNode {
  const { widgets, unit, method } = goal
  switch (key) {
    case 'completion_calendar': {
      const data = widgets[key]
      return data && <CalendarGrid from={data.from} to={data.to} dates={data.dates} color={color} />
    }
    case 'goal_streak_personal': {
      const data = widgets[key]
      return data && (
        <Streak links={data.current} longest={data.longest} rhythm={goal.rhythm} color={color}
          open={data.today?.outcome === 'pending'} status={personalStreakStatus(data.today, goal.rhythm)} />
      )
    }
    case 'goal_streak_group': {
      const data = widgets[key]
      return data && (
        <Streak links={data.current} longest={data.longest} color={color}
          rhythm={data.basis === 'collective' ? goal.collective_rhythm : goal.rhythm}
          open={data.today?.outcome === 'pending'}
          status={groupStreakStatus(goal, data.today, data.basis, data.threshold)} />
      )
    }
    case 'accomplishments_personal':
    case 'accomplishments_group': {
      const data = widgets[key]
      return data && <Total total={data.total} unit={data.unit} color={color} complete={method === 'complete'} />
    }
    case 'combined_attainment': {
      const data = widgets[key]
      if (!data) return null
      const summary = data.ratio === null ? 'Nobody is expected this period.'
        : `${percent(data.ratio)}% of everyone’s own targets.`
      return (
        <Stack direction="row" useFlexGap spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <ProgressRing ratio={data.ratio} color={color} label={summary} />
          <Box sx={{ flex: '1 1 140px' }}>
            <Typography sx={{ fontWeight: 700 }}>{totalOf(data.total, data.unit)} in all</Typography>
            <Typography variant="body2">
              {data.ratio === null ? summary : `${data.met} of ${count(data.eligible, 'member')} met their target.`}
            </Typography>
            {data.ratio !== null && (
              <Typography variant="body2" color="text.secondary">
                {summary} Work beyond a person’s own target counts in the total, not the percentage.
              </Typography>
            )}
          </Box>
        </Stack>
      )
    }
    case 'members_meeting_targets': {
      const data = widgets[key]
      return data && <MemberStatusList widget={data} method={method} unit={unit} color={color} />
    }
    case 'contribution_breakdown': {
      const data = widgets[key]
      return data && <BreakdownBars widget={data} color={color} />
    }
    case 'measurement_history': {
      const data = widgets[key]
      return data && (
        <LineChart entries={data.entries} target={data.target} baseline={data.baseline} unit={data.unit} color={color} />
      )
    }
    case 'progress_history_personal': {
      const data = widgets[key]
      return data && (
        <PeriodBars periods={data.periods} color={color} open={goal.me?.period?.date ?? null}
          unit={method === 'complete' ? 'days' : unit} />
      )
    }
    case 'collective_milestone_detail': {
      const data = widgets[key]
      if (!data) return null
      const ended = data.achieved_at ?? goal.archived_at
      const until = ended ? localDateOf(ended, zone) : goal.deadline_date && goal.deadline_date < today ? goal.deadline_date : today
      return <MilestoneChart daily={data.daily} total={data.total} target={data.target} unit={data.unit} until={until} color={color} />
    }
  }
}

function title(key: GoalWidgetKey, goal: GoalItem): string {
  const info = goalWidgetInfo[key]
  const whose = info.scope === 'group' ? 'Group'
    : goal.creator && !goal.creator.is_you ? `${displayName(goal.creator.display_name)}’s` : 'Your'
  return info.scope === 'group' && key === 'members_meeting_targets' ? 'Group: who has met it'
    : `${whose} ${info.title.toLowerCase()}`
}

export default function GoalWidgetGrid({ goal, today, zone, heading = 'h4' }: {
  goal: GoalItem; today: LocalDate; zone: string; heading?: 'h3' | 'h4'
}) {
  // Widgets arrive as an unordered object.
  const keys = goalWidgetKeys.filter((key) => goal.widgets[key] !== undefined)
  if (!keys.length) return null
  const context = { goal, today, zone, color: goalAccent(goal) }
  return (
    <TileGrid tiles={keys.map((key) => {
      const group = goalWidgetInfo[key].scope === 'group'
      const Icon = group ? Groups : Person
      return {
        key,
        size: goalWidgetInfo[key].size,
        // Group figures sit on the goal's own tint; a person's on white.
        tint: group ? 'background.default' : undefined,
        node: (
          <Stack component="section" spacing={1} aria-labelledby={`${goal.id}-${key}`}>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
              <Icon aria-hidden="true" sx={{ fontSize: 18, color: `${context.color}.main` }} />
              <Typography component={heading} variant="subtitle2" id={`${goal.id}-${key}`} sx={{ fontWeight: 700 }}>
                {title(key, goal)}
              </Typography>
            </Stack>
            {body(key, context)}
          </Stack>
        ),
      }
    })} />
  )
}
