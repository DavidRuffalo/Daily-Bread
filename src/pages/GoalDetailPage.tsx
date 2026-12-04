// One goal on its own: the goal as on the group page, then its records and past
// periods. Archived goals open here too, read-only.
import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import ArrowBack from '@mui/icons-material/ArrowBack'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import GoalContainer from '../components/goals/GoalContainer'
import GoalHistoryPanel from '../components/goals/GoalHistoryPanel'
import { GoalActionsContext } from '../components/goals/actions.ts'
import { GroupError, GroupLoading, GroupMissing } from '../components/GroupUnavailable'
import ContentCard from '../components/layout/ContentCard'
import PageHeading from '../components/layout/PageHeading'
import LiveAnnouncer from '../components/motion/LiveAnnouncer'
import { sessionStore } from '../hooks/sessionStore.ts'
import { useGoalHistory } from '../hooks/useGoalHistory.ts'
import { useGoalWrites } from '../hooks/useGoalWrites.ts'
import { useGroupPage } from '../hooks/useGroupPage.ts'
import { usePeriodRefresh } from '../hooks/usePeriodRefresh.ts'
import { draftKey, readDraft, writeDraft } from '../lib/page/drafts.ts'
import { findGoal } from '../lib/page/goals.ts'
import { uuidPattern } from '../lib/page/ids.ts'

export default function GoalDetailPage({ userId }: { userId: string }) {
  const { groupId = '', goalId = '' } = useParams()
  if (!uuidPattern.test(groupId) || !uuidPattern.test(goalId)) return <GoalMissing groupId={groupId} />
  return <Detail key={`${userId}-${goalId}`} userId={userId} groupId={groupId} goalId={goalId} />
}

function Detail({ userId, groupId, goalId }: { userId: string; groupId: string; goalId: string }) {
  const navigate = useNavigate()
  const group = useGroupPage(groupId)
  const [memberId, setMemberId] = useState<string | null>(null)
  const history = useGoalHistory(goalId, memberId)

  const { refresh: refreshPage } = group
  const { refresh: refreshHistory } = history
  const changed = useCallback(() => void refreshHistory(), [refreshHistory])
  const reloadAll = useCallback(() => {
    void refreshPage()
    void refreshHistory()
  }, [refreshPage, refreshHistory])
  usePeriodRefresh(group.page, group.fetchedAt, group.failures, reloadAll)

  // The composer lives on the group page; leave the text in its draft.
  const share = useCallback((text: string) => {
    const storage = sessionStore()
    const key = draftKey(userId, groupId, 'post')
    const draft = readDraft(storage, key)
    writeDraft(storage, key, { ...draft, text: draft.text.trim() ? `${draft.text.trimEnd()}\n\n${text}` : text })
    navigate(`/groups/${groupId}`, { state: { compose: true } })
  }, [userId, groupId, navigate])
  const answerCheckIn = useCallback(
    () => navigate(`/groups/${groupId}`, { state: { checkIn: true } }), [navigate, groupId])
  const actions = useGoalWrites({ userId, groupId, group, onChanged: changed, share, answerCheckIn })

  if (group.status === 'loading' || history.status === 'loading') return <GroupLoading />
  if (group.status === 'missing') return <GroupMissing />
  if (history.status === 'missing') return <GoalMissing groupId={groupId} />
  const { page } = group
  const data = history.history
  if (!page || !data) return <GroupError onRetry={() => { group.retry(); void refreshHistory() }} />
  // A goal that is neither on this page nor archived belongs elsewhere.
  const current = findGoal(page, goalId)
  if (!current && !data.goal.archived_at) return <GoalMissing groupId={groupId} />
  const goal = current ?? data.goal

  return (
    <GoalActionsContext.Provider value={actions}>
      <LiveAnnouncer>
        <Stack spacing={2}>
          <PageHeading title={`${goal.name} in ${page.group.name}`} />
          <Button component={Link} to={goal.archived_at ? `/groups/${groupId}/goals/archive` : `/groups/${groupId}`}
            startIcon={<ArrowBack />} sx={{ alignSelf: 'flex-start', minHeight: 44 }}>
            {goal.archived_at ? 'Past goals and campaigns' : page.group.name}
          </Button>
          {(group.failures > 0 || history.failed) && (
            <Alert severity="warning" action={<Button color="inherit" onClick={reloadAll}>Try again</Button>}>
              Unable to refresh. What you see may be out of date; unsent text is kept.
            </Alert>
          )}
          <Box sx={{ display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 7fr) minmax(0, 5fr)' } }}>
            <GoalContainer goal={goal} today={page.today} zone={page.time_zone} heading="h2" detailed />
            <GoalHistoryPanel history={data} today={page.today} zone={page.time_zone} memberId={memberId} onMember={setMemberId} />
          </Box>
        </Stack>
      </LiveAnnouncer>
    </GoalActionsContext.Provider>
  )
}

function GoalMissing({ groupId }: { groupId: string }) {
  return (
    <ContentCard>
      <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
        <Typography component="h1" variant="h5" sx={{ fontWeight: 700 }}>Goal not found</Typography>
        <Typography>This goal doesn’t exist, or it isn’t available to you.</Typography>
        <Button component={Link} to={uuidPattern.test(groupId) ? `/groups/${groupId}` : '/'} variant="contained">Go back</Button>
      </Stack>
    </ContentCard>
  )
}
