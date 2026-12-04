// The community feed and its actions. Argument names are the SQL names.
import type { Call } from './client.ts'
import type { CommunityFeed, Instant, PinResult, PostView, ReactionResult } from './types.ts'

export const prayerBodyLimit = 2000
export type PrayerResponse = { prayer_count: number; prayed: boolean }

export type PrayerUpdate = { id: string; body: string; created_at: Instant }

export type PrayerRequest = PrayerResponse & {
  id: string
  author_name: string
  body: string
  created_at: Instant
  answered_at: Instant | null
  mine: boolean
  updates: PrayerUpdate[]
}

export function communityApi(call: Call) {
  return {
    getGroupPrayerRequests: (args: { target_group_id: string; before_created_at?: Instant; before_id?: string },
      signal?: AbortSignal) => call<PrayerRequest[]>('get_group_prayer_requests', args, signal),
    postGroupPrayerRequest: (args: { target_group_id: string; request_id: string; request_body: string }) =>
      call<PrayerRequest>('post_group_prayer_request', args),
    setGroupPrayerResponse: (args: { target_request_id: string; active: boolean }) =>
      call<PrayerResponse>('set_group_prayer_response', args),
    postGroupPrayerUpdate: (args: { target_request_id: string; update_id: string; update_body: string }) =>
      call<PrayerUpdate>('post_group_prayer_update', args),
    setGroupPrayerAnswered: (args: { target_request_id: string; answered: boolean }) =>
      call<Pick<PrayerRequest, 'answered_at'>>('set_group_prayer_answered', args),
    withdrawGroupPrayerRequest: (args: { target_request_id: string }) =>
      call<boolean>('withdraw_group_prayer_request', args),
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
