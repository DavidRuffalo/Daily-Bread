// The group's conversation. Always present, with or without goals.
import { useMemo } from 'react'
import RefreshIcon from '@mui/icons-material/Refresh'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { GroupPage } from '../../lib/api/types.ts'
import { findPost, findThread } from '../../lib/page/feed.ts'
import { communityId, composerId, useActions, type CommunityState } from '../group/actions.ts'
import ContentCard from '../layout/ContentCard.tsx'
import FeedList from './FeedList.tsx'
import PinnedDiscussion from './PinnedDiscussion.tsx'
import PostField from './PostField.tsx'
import { CommunityContext } from './context.ts'

type Props = { page: GroupPage; community: CommunityState; focusComposer?: boolean }

export default function CommunityRegion({ page, community, focusComposer }: Props) {
  const { refreshFeed, loadOlder } = useActions()
  const { status, items } = community
  const pinned = page.pin?.post ?? null
  const thread = pinned ? findThread(items, pinned.id) : undefined
  const rest = pinned ? items.filter((item) => item.id !== pinned.id) : items

  const info = useMemo(() => ({
    today: page.today,
    zone: page.time_zone,
    canPin: page.viewer.can_manage,
    pinnedPostId: page.pin?.post.id ?? null,
    highlight: community.highlight,
    sentBody: (id: string) => findPost(community.items, id)?.body ?? undefined,
  }), [page.today, page.time_zone, page.viewer.can_manage, page.pin, community.highlight, community.items])

  return (
    <CommunityContext.Provider value={info}>
      <ContentCard>
        <Stack component="section" id={communityId} tabIndex={-1} spacing={2} aria-labelledby="community-heading"
          sx={{ outline: 'none', scrollMarginTop: 80 }}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography component="h2" variant="h6" id="community-heading" sx={{ fontWeight: 700 }}>Community</Typography>
            <Button startIcon={<RefreshIcon />} onClick={refreshFeed} disabled={community.refreshing} sx={{ minHeight: 44 }}>
              Refresh
            </Button>
          </Stack>

          {pinned && <PinnedDiscussion key={pinned.id} post={thread ?? pinned} replies={thread?.replies ?? []} />}

          {status === 'loading' ? (
            <Stack spacing={1} role="status" aria-label="Loading the community">
              <Skeleton variant="rounded" height={96} />
              <Skeleton variant="rounded" height={96} />
            </Stack>
          ) : (
            <>
              {community.error && (
                <Alert severity="error" action={<Button color="inherit" onClick={refreshFeed}>Try again</Button>}>
                  {community.error}
                </Alert>
              )}
              <PostField parentId={null} inputId={composerId} label="Share with your group" submit="Post"
                autoFocus={focusComposer} acceptsShared />
              {status === 'ready' && items.length === 0 && !pinned && (
                <Stack spacing={1} sx={{ alignItems: 'center', textAlign: 'center', py: 3, bgcolor: 'soil.soft', borderRadius: 1.5 }}>
                  <Typography variant="h6" component="p" sx={{ fontWeight: 700 }}>Start the conversation</Typography>
                  <Typography>Say hello, ask a question, or share how it’s going.</Typography>
                  <Button onClick={() => document.getElementById(composerId)?.focus()}>Write the first post</Button>
                </Stack>
              )}
              {status === 'ready' && rest.length > 0 && <FeedList items={rest} />}
              {community.hasOlder && (
                <Button onClick={loadOlder} disabled={community.loadingOlder} sx={{ minHeight: 44 }}>
                  {community.loadingOlder ? 'Loading…' : 'Load older'}
                </Button>
              )}
            </>
          )}
        </Stack>
      </ContentCard>
    </CommunityContext.Provider>
  )
}
