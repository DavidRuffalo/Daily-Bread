// The community feed and its actions. Argument names are the SQL names.
import type { Call } from './client.ts'
import type { CommunityFeed, Instant, PinResult, PostView, ReactionResult } from './types.ts'

export function communityApi(call: Call) {
  return {
    getCommunityFeed: (args: {
      group_id: string; before_created_at?: Instant; before_id?: string; page_size?: number
    }) => call<CommunityFeed>('get_community_feed', args),
    createPost: (args: { group_id: string; request_id: string; body: string; parent_id: string | null }) =>
      call<PostView>('create_post', args),
    setReaction: (args: { post_id: string; kind: 'encourage'; active: boolean }) =>
      call<ReactionResult>('set_reaction', args),
    pinPost: (args: { post_id: string }) => call<PinResult>('pin_post', args),
    unpinPost: (args: { group_id: string }) => call<boolean>('unpin_post', args),
  }
}
