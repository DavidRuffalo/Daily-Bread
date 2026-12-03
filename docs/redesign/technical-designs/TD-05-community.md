# TD-05 — Community

**Status:** Approved 2026-12-03.
**Specification:** the frozen [07](../ux/07-configuration-logic-and-group-composition.md) §3, §4 (responses), §7.
**Depends on:** [TD-04](TD-04-group-composition-and-widgets.md). Backend: TD-01 §4.10–§4.11, §6.

## 1. Place in the page

Community is always present, including with no goals. It is a side column from 1200 px and the last region below that (TD-04 §5.2). A discussion shortcut sits in the accountability card at every width: it shows today's pinned discussion, if any, and moves focus to the community region.

| Block, in order | Content |
|---|---|
| Today's discussion | The pinned post, its replies, a reply field; "Pinned until midnight" |
| Composer | "Share with your group" |
| Feed | Newest first, grouped under "Today" and earlier dates in the group time zone, so current and past context are distinct |
| Load older | Keyset paging |

## 2. Items

| `type` | Presentation |
|---|---|
| `post` | Author, time, text, encourage, replies |
| `check_in_answer` | The question it answered, "Check-in" label with its period date, text, encourage, replies |
| `reply` | One indented level under its parent |
| `celebration` | Harvest card: goal name, total against target, link to the goal; encourage and replies. No author |
| `legacy_check_in` | "Earlier check-in": status, question, text. Read-only |

Textless check-ins, goal progress, and goal responses never appear here (07 §3, §7). Goal responses are read on the goal: in its record list and, for other members, on `GoalDetailPage` with the member selector (TD-04 §10).

## 3. Actions

| Action | RPC | Rules |
|---|---|---|
| Read | `get_community_feed(group_id, before_created_at, before_id, page_size)` | Replies arrive with their parent |
| Post, reply | `create_post(group_id, request_id, body, parent_id)` | 1–2,000 characters; draft kept on failure |
| Encourage | `set_reaction(post_id, 'encourage', active)` | Optimistic; revert on failure. Earns no check-in credit |
| Pin, unpin | `pin_post`, `unpin_post` | Owner only; top-level posts; pinning replaces today's pin |
| Pinned post | `get_group_page().pin` | Expires at `expires_at`; the post stays in the feed |

No editing, deletion, or direct messages (Q12).

## 4. Accountability links

| Moment | Behavior |
|---|---|
| Post or reply, quick mode | `create_post` returns no credit flag: refetch the page, and if `check_in.me.credited` turned true, show "Counted as your check-in" on the updated card |
| Post or reply, guided mode, answer outstanding | "Posted. Today's question still needs your answer", linking to it |
| Guided answer submitted | The new answer appears in the feed once and is briefly highlighted |
| Owner opens a conversation | "Pin for today" is available on any top-level post, including a newly written one. Guiding questions are posts, not settings |
| Goal response saved | Optional "Also post to community" prefills the composer; the member sends it or not |
| Campaign achieved | The recorder sees the celebration at once; others see the feed card. The system creates one entry; the client never posts it |

## 5. Files and state

```text
src/components/community/
  CommunityRegion.tsx  PinnedDiscussion.tsx  DiscussionShortcut.tsx  Composer.tsx
  FeedList.tsx  FeedItem.tsx  AnswerItem.tsx  CelebrationItem.tsx  LegacyItem.tsx
  ReplyThread.tsx  EncourageButton.tsx
src/hooks/useCommunityFeed.ts
src/lib/api/community.ts
```

```ts
useCommunityFeed(groupId): { status, items: FeedItem[], hasOlder: boolean,
  loadOlder(), refresh(), post(body, parentId?), react(postId, active) }
```

- Items merge by id, so a refresh or retry never duplicates a post.
- A refresh keeps loaded older pages, open threads, scroll position, and typed text.
- Refresh happens after the viewer's own writes, on tab focus, and by a Refresh button. No live subscription.
- `CommunityRegion` receives its actions through context like other interactions, so the preview shows sample discussion without writes.

## 6. States and accessibility

| State | Behavior |
|---|---|
| Loading | Skeleton items |
| Empty | "Start the conversation" with the composer focused on request |
| Error | Inline alert with retry; the rest of the page keeps working |
| Removed from group | `42501` leads to the page's not-a-member state |

- The feed is a list of `article` elements with author and time in each accessible name.
- Encourage is a toggle button with its count ("Encourage, 3, pressed").
- New content after posting is announced; focus returns to the composer.
- Legacy and celebration items are distinguished by label and icon, not colour alone.
- The only motion is the encourage pop, answer highlight, and one celebration entrance (TD-04 §8).

## 7. Removals

`checkins/CheckInFeed`, `hooks/useGroupCheckIns`, and `lib/checkIns` go once the feed ships. `statusLabels` and `weeklyDate` move into `LegacyItem` helpers.

## 8. Tests

| Test | Covers |
|---|---|
| Unit | Date grouping in the group zone, merging, cursor handling |
| Browser, mocked | Each item type; pin shortcut; replies; optimistic reaction rollback; keyboard use; no composer text lost on error |
| Browser, local | Post, reply, encourage, pin and unpin across two members; guided answer appears once; reply earns quick credit; reaction does not; celebration appears once; legacy check-in still readable |
