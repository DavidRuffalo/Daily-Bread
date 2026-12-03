// The only place the order of a group page is decided (TD-04 section 5.1).
import type { GoalCreator, GoalItem, GroupPage } from '../api/types.ts'
import { checkInWidgetKeys } from '../config/compatibility.ts'
import type { CheckInWidgetKey } from '../config/compatibility.ts'

export type RegionKey = 'identity' | 'accountability' | 'featured' | 'shared' | 'personal' | 'community'

export type MemberGoals = { creator: GoalCreator; goals: GoalItem[] }

export type PageLayout = {
  // Regions in reading order. An empty region is never listed.
  regions: RegionKey[]
  // Participation sits beside the check-in action; the other tiles follow it.
  participation: boolean
  tiles: CheckInWidgetKey[]
  featured: GoalItem | null
  shared: GoalItem[]
  personal: { yours: GoalItem[]; others: MemberGoals[]; canAdd: boolean } | null
}

export function compose(page: GroupPage): PageLayout {
  // Widgets arrive as an unordered object.
  const selected = checkInWidgetKeys.filter((key) => page.check_in.widgets[key] !== undefined)
  const featured = page.goals.find((goal) => goal.featured) ?? null
  const shared = page.goals.filter((goal) => goal !== featured)

  const yours: GoalItem[] = []
  const others = new Map<string, MemberGoals>()
  for (const goal of page.personal_goals) {
    const creator = goal.creator
    if (!creator || creator.is_you) {
      yours.push(goal)
      continue
    }
    const group = others.get(creator.member_id) ?? { creator, goals: [] }
    group.goals.push(goal)
    others.set(creator.member_id, group)
  }
  const canAdd = page.viewer.can_create_personal_goal
  const personal = yours.length || others.size || canAdd
    ? { yours, others: [...others.values()], canAdd }
    : null

  const regions: RegionKey[] = ['identity', 'accountability']
  if (featured) regions.push('featured')
  if (shared.length) regions.push('shared')
  if (personal) regions.push('personal')
  regions.push('community')

  return {
    regions,
    participation: selected.includes('participation_current'),
    tiles: selected.filter((key) => key !== 'participation_current'),
    featured,
    shared,
    personal,
  }
}
