// Maps each selected check-in widget to its component and packs the tiles.
import type { ReactNode } from 'react'
import type { CheckInState } from '../../lib/api/types.ts'
import type { CheckInWidgetKey } from '../../lib/config/compatibility.ts'
import HarvestTotal from './HarvestTotal.tsx'
import ParticipationField from './ParticipationField.tsx'
import StreakTile from './StreakTile.tsx'
import TileGrid from './TileGrid.tsx'
import { groupToday, personalToday } from './wording.ts'
import { checkInWidgetInfo } from './registry.ts'

const tints: Record<CheckInWidgetKey, string> = {
  participation_current: 'background.paper',
  checkin_streak_personal: 'sprout.soft',
  checkin_streak_group: 'pending.soft',
  checkin_total_personal: 'soil.soft',
  checkin_total_group: 'harvest.soft',
}

function widget(key: CheckInWidgetKey, checkIn: CheckInState): ReactNode {
  const { widgets, schedule } = checkIn
  const { title } = checkInWidgetInfo[key]
  switch (key) {
    case 'participation_current':
      return widgets[key] && <ParticipationField key={widgets[key].period_date} widget={widgets[key]} schedule={schedule} />
    case 'checkin_streak_personal':
      return widgets[key] && (
        <StreakTile title={title} schedule={schedule} tone="sprout" current={widgets[key].current}
          longest={widgets[key].longest} open={widgets[key].today?.outcome === 'pending'}
          status={personalToday(widgets[key].today, schedule)} />
      )
    case 'checkin_streak_group':
      return widgets[key] && (
        <StreakTile title={title} schedule={schedule} tone="pending" current={widgets[key].current}
          longest={widgets[key].longest} open={widgets[key].today?.outcome === 'pending'}
          status={groupToday(widgets[key].today, widgets[key].threshold)} />
      )
    case 'checkin_total_personal':
      return widgets[key] && (
        <HarvestTotal title={title} total={widgets[key].total} picture="jar"
          unit={widgets[key].total === 1 ? 'check-in' : 'check-ins'} empty="Your first check-in starts the jar." />
      )
    case 'checkin_total_group':
      return widgets[key] && (
        <HarvestTotal title={title} total={widgets[key].total} picture="basket"
          unit={widgets[key].total === 1 ? 'check-in' : 'check-ins'} empty="The first check-in starts the harvest." />
      )
  }
}

export function Participation({ checkIn }: { checkIn: CheckInState }) {
  return widget('participation_current', checkIn)
}

export function WidgetGrid({ keys, checkIn }: { keys: CheckInWidgetKey[]; checkIn: CheckInState }) {
  if (!keys.length) return null
  return (
    <TileGrid tiles={keys.map((key) => ({
      key, size: checkInWidgetInfo[key].size, tint: tints[key], node: widget(key, checkIn),
    }))} />
  )
}
