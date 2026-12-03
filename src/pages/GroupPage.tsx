import { useCallback, useEffect, useState } from 'react'
import { useLocation, useParams } from 'react-router'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import GroupPageView from '../components/group/GroupPageView'
import { ActionsContext } from '../components/group/actions.ts'
import GroupSettingsDialog from '../components/GroupSettingsDialog'
import { GroupError, GroupLoading, GroupMissing } from '../components/GroupUnavailable'
import { useGroups } from '../context/GroupsContext'
import { useCommunityFeed } from '../hooks/useCommunityFeed.ts'
import { useGroupActions } from '../hooks/useGroupActions.ts'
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

function GroupScreen({ groupId, userId }: { groupId: string; userId: string }) {
  const { reload: reloadGroups, updateGroupName } = useGroups()
  const group = useGroupPage(groupId)
  const feed = useCommunityFeed(groupId)
  const [highlight, setHighlight] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const actions = useGroupActions({ userId, groupId, group, feed, onAnswer: setHighlight })

  // Arriving from a group tile's Check in button: jump to the check-in.
  const location = useLocation()
  const focusCheckIn = (location.state as { checkIn?: boolean } | null)?.checkIn === true

  const { refresh: refreshPage } = group
  const { refresh: refreshFeed, reach } = feed
  const reloadAll = useCallback(() => {
    void refreshPage()
    void refreshFeed()
  }, [refreshPage, refreshFeed])
  usePeriodRefresh(group.page, group.fetchedAt, group.failures, reloadAll)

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
      <Stack spacing={2}>
        {group.failures > 0 && (
          <Alert severity="warning" action={<Button color="inherit" onClick={reloadAll}>Try again</Button>}>
            Unable to refresh. What you see may be out of date; unsent text is kept.
          </Alert>
        )}
        <GroupPageView page={shown} focusCheckIn={focusCheckIn} onOpenMembers={() => setDialogOpen(true)}
          community={{
            status: feed.status, items: feed.items, hasOlder: feed.hasOlder, loadingOlder: feed.loadingOlder,
            refreshing: feed.refreshing, error: feed.error, highlight,
          }} />
      </Stack>
      <GroupSettingsDialog page={shown} open={dialogOpen} onClose={() => setDialogOpen(false)}
        onChanged={reloadAll}
        onRenamed={(name) => { updateGroupName(groupId, name); void refreshPage() }} />
    </ActionsContext.Provider>
  )
}
