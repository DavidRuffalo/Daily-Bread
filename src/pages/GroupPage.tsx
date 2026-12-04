import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import GroupPageView from '../components/group/GroupPageView'
import { ActionsContext, checkInId, goTo } from '../components/group/actions.ts'
import { GoalActionsContext } from '../components/goals/actions.ts'
import GroupSettingsDialog from '../components/GroupSettingsDialog'
import { GroupError, GroupLoading, GroupMissing } from '../components/GroupUnavailable'
import { useGroups } from '../context/GroupsContext'
import { useCommunityFeed } from '../hooks/useCommunityFeed.ts'
import { useGoalWrites } from '../hooks/useGoalWrites.ts'
import { useGroupActions } from '../hooks/useGroupActions.ts'
import { useShareBox } from '../hooks/useShareBox.ts'
import { useGroupPage } from '../hooks/useGroupPage.ts'
import { usePeriodRefresh } from '../hooks/usePeriodRefresh.ts'
import { findThread } from '../lib/page/feed.ts'
import { uuidPattern } from '../lib/page/ids.ts'

export default function GroupPage({ userId }: { userId: string }) {
  const { groupId = '' } = useParams()
  if (!uuidPattern.test(groupId)) return <GroupMissing />
  // Remount per group and user so no state carries over between them.
  return <GroupScreen key={`${userId}-${groupId}`} groupId={groupId} userId={userId} />
}

const answerCheckIn = () => goTo(checkInId)

function GroupScreen({ groupId, userId }: { groupId: string; userId: string }) {
  const { reload: reloadGroups } = useGroups()
  const group = useGroupPage(groupId)
  const feed = useCommunityFeed(groupId)
  const [highlight, setHighlight] = useState<string | null>(null)
  // A group just created opens on its invitation.
  const location = useLocation()
  const arrival = location.state as
    { checkIn?: boolean; compose?: boolean; invite?: boolean; zoneFallback?: boolean } | null
  const [dialogOpen, setDialogOpen] = useState(arrival?.invite === true)
  const [welcome] = useState(() => arrival?.invite ? { zoneFallback: !!arrival.zoneFallback } : null)
  const navigate = useNavigate()
  // Only once: a reload or a return does not reopen the invitation.
  const invited = arrival?.invite === true
  const { pathname } = location
  useEffect(() => {
    if (invited) navigate(pathname, { replace: true, state: null })
  }, [invited, navigate, pathname])
  const shareBox = useShareBox()
  const actions = useGroupActions({
    userId, groupId, group, feed, onAnswer: setHighlight, onShared: shareBox.listen,
  })

  // Arriving from a group tile's Check in button, or from a goal's page with
  // something to share.
  const focusCheckIn = arrival?.checkIn === true
  const focusComposer = arrival?.compose === true

  const { refresh: refreshPage } = group
  const { refresh: refreshFeed, reach } = feed
  const reloadAll = useCallback(() => {
    void refreshPage()
    void refreshFeed()
  }, [refreshPage, refreshFeed])
  usePeriodRefresh(group.page, group.fetchedAt, group.failures, reloadAll)
  const feedChanged = useCallback(() => void refreshFeed(), [refreshFeed])
  const goalActions = useGoalWrites({
    userId, groupId, group, onChanged: feedChanged, share: shareBox.offer, answerCheckIn,
  })

  // Today's discussion may be older than the newest page; fetch its replies.
  const pinnedPost = group.page?.pin?.post.id
  const needsPinned = !!pinnedPost && feed.status === 'ready' && !findThread(feed.items, pinnedPost)
  useEffect(() => {
    if (needsPinned) void reach(pinnedPost)
  }, [needsPinned, pinnedPost, reach])

  useEffect(() => {
    if (group.status === 'missing') reloadGroups()
  }, [group.status, reloadGroups])

  if (group.status === 'loading') return <GroupLoading />
  if (group.status === 'missing') return <GroupMissing />
  if (!group.page) return <GroupError onRetry={group.retry} />

  const pinned = group.page.pin
  const shown = pinned && feed.pending[pinned.post.id]
    ? { ...group.page, pin: { ...pinned, post: { ...pinned.post, reactions: { encourage: feed.pending[pinned.post.id] } } } }
    : group.page

  return (
    <ActionsContext.Provider value={actions}>
      <GoalActionsContext.Provider value={goalActions}>
        <Stack spacing={2}>
          {group.failures > 0 && (
            <Alert severity="warning" action={<Button color="inherit" onClick={reloadAll}>Try again</Button>}>
              Unable to refresh. What you see may be out of date; unsent text is kept.
            </Alert>
          )}
          <GroupPageView page={shown} focusCheckIn={focusCheckIn} focusComposer={focusComposer} onOpenMembers={() => setDialogOpen(true)}
            community={{
              status: feed.status, items: feed.items, hasOlder: feed.hasOlder, loadingOlder: feed.loadingOlder,
              refreshing: feed.refreshing, error: feed.error, highlight,
            }} />
        </Stack>
      </GoalActionsContext.Provider>
      <GroupSettingsDialog page={shown} open={dialogOpen} onClose={() => setDialogOpen(false)}
        notice={welcome ? `${shown.group.name} is ready. Invite people to join you.${
          welcome.zoneFallback ? ' Your time zone was not recognized, so dates follow America/Chicago.' : ''}` : null} />
    </ActionsContext.Provider>
  )
}
