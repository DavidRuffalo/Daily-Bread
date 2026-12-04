// The real group page and goal card, drawn from a draft. They are inert and
// their actions refuse, so a preview can never write.
import { useMemo, type ReactNode } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import { toAppError } from '../../lib/api/errors.ts'
import type { GoalItem, GroupPage } from '../../lib/api/types.ts'
import GoalContainer from '../goals/GoalContainer.tsx'
import { GoalActionsContext, type GoalActions } from '../goals/actions.ts'
import GroupPageView from '../group/GroupPageView.tsx'
import { ActionsContext, type PageActions } from '../group/actions.ts'
import LiveAnnouncer from '../motion/LiveAnnouncer.tsx'

const refusal = async () => ({ ok: false as const, error: toAppError(null) })
const nothing = async () => null

function Inert({ groupId, children }: { groupId: string; children: ReactNode }) {
  const [page, goals] = useMemo((): [PageActions, GoalActions] => {
    const shared = { mode: 'preview' as const, storage: null, userId: 'preview', groupId }
    return [{
      ...shared, checkIn: refusal, post: refusal, findSent: async () => undefined, react: nothing, pin: nothing,
      unpin: nothing, refreshFeed: () => {}, loadOlder: () => {}, onShared: () => () => {},
    }, {
      ...shared, record: refusal, findRecord: async () => undefined, voidRecord: nothing, setTarget: nothing,
      share: () => {}, answerCheckIn: () => {},
    }]
  }, [groupId])
  return (
    <ActionsContext.Provider value={page}>
      <GoalActionsContext.Provider value={goals}>
        <Box inert>{children}</Box>
      </GoalActionsContext.Provider>
    </ActionsContext.Provider>
  )
}

export function GroupPreview({ page }: { page: GroupPage }) {
  return (
    <Inert groupId={page.group.id}>
      <GroupPageView page={page} stacked focusCheckIn={false} onOpenMembers={() => {}}
        community={{
          status: 'ready', items: [], hasOlder: false, loadingOlder: false, refreshing: false, error: null,
          highlight: null,
        }} />
    </Inert>
  )
}

export function GoalPreview({ goal, today, zone, groupId }: {
  goal: GoalItem | null; today: string; zone: string; groupId: string
}) {
  if (!goal) return <Alert severity="info">Choose how progress is recorded to see this goal.</Alert>
  return (
    <Inert groupId={groupId}>
      <LiveAnnouncer>
        <GoalContainer key={`${goal.method}-${goal.participation}-${goal.rhythm}`} goal={goal} today={today} zone={zone} />
      </LiveAnnouncer>
    </Inert>
  )
}
