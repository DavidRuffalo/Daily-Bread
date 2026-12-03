# TD-04 — Group composition, widgets, and frontend foundation

**Status:** Approved 2026-12-03, including D1–D6. TD-06 §1 lists the added requirements.
**Base revision:** `redesign/backend-foundation` at `91f888c`.
**Specification:** the frozen [07](../ux/07-configuration-logic-and-group-composition.md), mainly §5–§7.
**Set:** this document holds the shared frontend architecture. [TD-03](TD-03-configuration-experiences.md) covers configuration, [TD-05](TD-05-community.md) community, and [TD-06](TD-06-roadmap-and-verification.md) increments and verification.

## 1. Decisions for review

| ID | Decision | Recommendation |
|---|---|---|
| D1 | Add three read-only backend additions (§10) | Approve. Without them members cannot open another member's shared-goal records, archived goals, or past check-in periods |
| D2 | Libraries | Prefer existing libraries, SVG, CSS, MUI transitions, and React state. Add a library where meaningful animation or visual quality needs it |
| D3 | Test tooling | Pure logic runs under `node --test` (no new dependency). Add one browser-test dependency, `axe-core`, for accessibility checks |
| D4 | Banner and icon assets (H10) | Bundled SVG banners and a curated set of MUI icons; no uploads |
| D5 | Goal ordering control | Move up and move down buttons. Drag-and-drop stays exploratory (06 §6) |
| D6 | Desktop layout | Participation in a main column, community in a side column from 1200 px (§5.2) |

## 2. Current frontend

| Existing | Action |
|---|---|
| `layout/AppLayout`, `TopBar`, `PageHeading`, `ContentCard`, `CenteredLayout`, `Placeholder`, `Logo` | Keep |
| `layout/NavDrawer` | Show each group's icon instead of initials |
| `GroupsProvider`, `GroupsContext` | Load `get_my_groups_overview`; expose `role` and `iconKey`. Replaces `useGroupActivity` |
| `GroupsDashboard`, `GroupCard` | Keep the layout. Show period status and "N of M checked in" in group time (fixes TD-00 C6) |
| `GroupInviteControls`, `GroupMemberRoster`, `LeaveGroupControl` | Reuse unchanged in the manage page and a members dialog |
| `pages/GroupPage` | Rewrite around §5 |
| `CheckInForm`, `WeeklyCheckIn`, `QuestionEditor`, `CheckInFeed`, `useGroupCheckIns` | Remove when replaced. Legacy items arrive through the community feed |
| `CreateGroupForm`, `GroupNameEditor` | Replaced by TD-03 |
| `lib/relativeTime`, `lib/returnPath`, `lib/groupInvite` | Keep |

The design conventions in [`docs/redesign.md`](../../redesign.md) still apply: content on `ContentCard`, theme values only, small components, shared data loaded once.

## 3. Routes

| Route | Page file | Who |
|---|---|---|
| `/` | `GroupsDashboard` | Member |
| `/groups/new` | `pages/CreateGroupPage` | Signed in |
| `/groups/:groupId` | `pages/GroupPage` | Member |
| `/groups/:groupId/manage` | `pages/ManageGroupPage` | Owner |
| `/groups/:groupId/goals/new` | `pages/GoalEditorPage` (`?scope=` and `?kind=`) | Owner; member for personal |
| `/groups/:groupId/goals/:goalId` | `pages/GoalDetailPage` | Member |
| `/groups/:groupId/goals/:goalId/edit` | `pages/GoalEditorPage` | Owner or creator |
| `/groups/:groupId/history` | `pages/CheckInHistoryPage` | Member |

Signed out, `App.tsx` redirects `/groups/*` to sign-in; `returnPath` already brings the person back. `AppLayout.usePageTitle` gains these titles. The existing GitHub Pages `404.html` copy covers reloads.

## 4. Data layer

### 4.1 Files

```text
src/lib/api/       types.ts  errors.ts  groups.ts  goals.ts  community.ts
src/lib/page/      compose.ts  packTiles.ts  format.ts  clock.ts
src/lib/config/    (TD-03)
src/lib/preview/   sample.ts
src/hooks/         useGroupPage.ts  useGroupActions.ts  useRequestId.ts  usePeriodRefresh.ts
src/components/    group/  checkin/  goals/  widgets/  viz/  motion/  community/  config/
```

- `types.ts` hand-writes the RPC shapes (TD-01 §15.2, TD-02 §11): `GroupPage`, `GoalItem`, `CheckInState`, one type per widget key, `FeedItem`, `GroupConfig`, `GoalDefinition`.
- New code reaches Supabase only through `lib/api`.

### 4.2 RPC use

| UI need | RPC |
|---|---|
| Group page | `get_group_page` |
| My groups, drawer, titles | `get_my_groups_overview` |
| Check-in | `check_in(group_id, request_id, expected_period_date, answer, expected_question)` |
| Goal record, correction | `record_goal_activity(goal_id, request_id, expected_local_date, kind, amount, response, expected_prompt)`, `void_goal_activity` |
| Own target | `set_my_goal_target` |
| Goal and member history | `get_goal_history` (extended, §10) |
| Archived goals, check-in history | New reads (§10) |
| Configuration | TD-03 |
| Community | TD-05 |

### 4.3 State

No global store. Context stays limited to groups, and to the page actions below.

```ts
useGroupPage(groupId): { status: 'loading' | 'ready' | 'missing' | 'error',
  page?: GroupPage, refreshing: boolean, refresh(): void, applyGoal(item: GoalItem): void }

interface GroupActions {           // provided by context to every interaction
  mode: 'live' | 'preview'
  checkIn(input): Promise<Result>
  record(goalId, input): Promise<Result>
  voidRecord(goalId, activityId): Promise<Result>
  setTarget(goalId, value): Promise<Result>
}
```

- After a write: apply the returned goal item at once (drives the animation), then refetch the page in the background, because one record can change check-in state, sprints, and group widgets. Old content stays visible while refetching.
- `usePeriodRefresh` refetches at the earliest `closes_at`, `check_in.next_opens_at` (the only boundary on an unscheduled day), or pin `expires_at`, measured against `server_now`, and when the tab becomes visible. The device's date is never used for periods.
- `useRequestId(payload)` keeps one id until the payload changes or the write succeeds.

### 4.4 Errors

`errors.ts` maps a PostgREST error to `{kind, key, fields}` and holds every user message.

| Condition | Behavior |
|---|---|
| `42501` on a read | "Not found or not a member" card; reload groups |
| `date_changed`, `period_changed` | Refetch, new request id, keep typed text, say the day changed |
| `question_changed`, `prompt_changed` | Refetch, show the new question, keep the text, require another submit |
| `already_completed`, `already_answered` | Refetch; show the recorded state, not an error |
| `goal_closed`, `target_locked`, `correction_window_closed` | Inline explanation; refetch |
| `request_reused` | New id; ask to submit again |
| Network failure | Keep text and id so retry is safe |
| `22023` | Message beside the named field |

## 5. Composition

### 5.1 Pure composition

`compose(page): PageLayout` in `lib/page/compose.ts` is the only place order is decided.

| Region | Rule |
|---|---|
| Identity | Banner (`banner_focus_y`), icon, name, description, member count (opens roster), Manage for owners |
| Accountability | Check-in interaction, then selected check-in widgets in canonical order (`lib/config/compatibility.ts`; widgets arrive as an unordered object), participation first. Discussion shortcut, history link |
| Featured | The goal with `featured: true`, removed from the shared list |
| Shared | Remaining `goals` in server order, campaigns included |
| Personal | Present if there are personal goals or the viewer may create one. "Your goals" with Add, then one group per other member in server order |
| Community | Always (TD-05) |

No empty region or placeholder panel is ever returned. Owners and members get the same regions; only `viewer.can_manage` adds the Manage link.

### 5.2 Responsive rules

| Width | Layout |
|---|---|
| Below 1200 px | One column in the table order |
| 1200 px and up | Participation regions in the main column (8 of 12); community in the side column (4 of 12). Identity spans both |

- DOM order always equals the one-column order, so keyboard and screen-reader order never change.
- Inside the accountability card at 900 px and up, the action sits left and participation right.
- Other members' personal goals render collapsed to one summary row (name, creator, status) that expands in one step to the full read-only container, with its timeline, progress, and selected widgets. The collapse only controls length; only the creator can configure or record.

### 5.3 Widget packing

`packTiles(keys, columns)` lays tiles in canonical order. Sizes: compact 1, half 2, full 4 columns. Container width sets columns: under 480 px every tile is full; under 840 px two columns; otherwise four. A tile that would leave a hole widens the previous tile; the last tile fills its row. The same inputs always give the same layout.

## 6. Goal containers

`goals/GoalContainer` renders, in order: header (name; method, rhythm, scope and creator chips; deadline), primary interaction with built-in status, required milestone, own-target control, widget grid, links to detail and (if `can_manage`) edit.

| Configuration | Primary interaction | Design |
|---|---|---|
| Complete | `CompleteAction` | One large seed button, "Mark done". Quiet "Not yet today" records an incomplete report. Done shows a grown sprout and the date; one-time shows a harvested state. Never a failure image |
| Add | `AddAction` | Segmented bar toward the target with the running total. Quick chips (`+1` and the last amount) plus an amount field. Amounts beyond the target appear as "+N extra", not clipped |
| Update | `UpdateAction` | Large current value, target and direction arrow, "New value" field. A baseline-to-target gauge appears only when `ratio` is not null; otherwise value and target alone. Copy states that earlier values are kept |
| Linked sprint | None | Milestone with "Counts from *Source*" and a button that scrolls to the source. No second logging control |
| Community challenge | Method action above | Action plus its own milestone |
| Collective only | Method action | Milestone and "Your contribution"; no invented personal target |
| Both | Method action | Individual status and a separately labelled milestone |
| Another member's personal goal | None | Read-only status and widgets, labelled with the creator |

Rules for every action:
- Buttons render only when `can_participate`. A closed goal states why.
- **Response:** `optional` or `required` opens the prompt inline before confirming, labelled "Saved with this goal. Not posted to the community." Required disables confirm until filled; an incomplete report never requires it.
- **Share:** after saving a response, "Also post to community" opens the composer prefilled. Nothing posts unless the member sends it.
- **Corrections:** `goals/RecordList` shows recent records; "Remove" appears only when `can_correct`, with a note that check-in credit stays.
- **Own target:** `goals/TargetPicker` when `can_set_target`; shows any `pending_target` with its start date.
- **Feedback:** success text, `aria-live` announcement, then animation. `achieved_goal_ids` triggers the celebration once.
- **Check-in:** if `check_in.me.credited` turns from false to true across the write and refetch, say the record counted. The returned `check_in_credited` only says that some credit covers the record, so it cannot show this. In guided mode with `answer_required`, keep the question visibly outstanding.

### Check-in interaction

| State | Quick | Guided |
|---|---|---|
| Open, not credited | Large "Check in" seed | Question, text field, "Posts to the community", Submit |
| Credited | Grown sprout, "Counted for today / this week" | Same, with the posted answer linked |
| No period today | Next expected day from `next_opens_at` | Same |
| Pending change | "From *date*: weekly check-ins" | Same |

`/history` shows past periods as a calendar of credited, not credited, neutral, and open, with the group result. It is visually separate from the current period.

## 7. Widgets

`widgets/registry.ts` (pure data: key, scope, size, title, gallery text) is shared by pages, galleries, and previews. `widgets/render.tsx` maps each key to a component that takes only server-shaped data. `WidgetTile` wraps each on a `ContentCard` with a title naming its scope ("Your…" or "Group…").

| Key | Component and visualization | Size |
|---|---|---|
| `participation_current` | `ParticipationField`: one plot per member with initials; sprouts when credited; newcomers marked "joins next period"; "3 of 4" | half |
| `checkin_streak_personal`, `checkin_streak_group` | `StreakTile`: vine with one leaf per success, current and longest, unit in periods; group shows "needs N of M", pending or "met so far" | compact |
| `checkin_total_personal`, `checkin_total_group` | `HarvestTotal`: basket and count labelled "check-ins, all time" | compact |
| `completion_calendar` | `CalendarGrid`: 90 days, weeks starting Monday | full |
| `goal_streak_personal`, `goal_streak_group` | `StreakTile`, labelled with the goal | compact |
| `accomplishments_personal`, `accomplishments_group` | `HarvestTotal` with unit | compact |
| `combined_attainment` | `ProgressRing` (capped), then total including extra and members meeting | half |
| `members_meeting_targets` | `MemberStatusList`: roster order, no ranking; includes the unnamed `former` count | half |
| `contribution_breakdown` | `BreakdownBars`: roster order, no ranking; unnamed former row | half |
| `measurement_history` | `LineChart` with target line and baseline | full |
| `progress_history_personal` | `PeriodBars`: last 12 periods against target | full |
| `collective_milestone_detail` | `MilestoneChart`: cumulative daily growth toward target | full |

- Required milestones (`Milestone` in `viz/`) come from `collective`, not from a widget key: a field that fills toward harvest, with the real total beyond 100%.
- Every chart in `viz/` is SVG with a one-sentence accessible summary and a "Show as table" disclosure.
- Empty data shows a next step inside the tile ("Record a value to start the line"), never a blank chart.

### Preview reuse

Previews render the same `group/GroupPageView` with a `GroupPage` built by `lib/preview/sample.ts` from the draft, and a `GroupActions` whose `mode` is `preview`: tapping an action updates local sample state and plays the same animation. A "Preview with sample data" band is always visible.

An ESLint `no-restricted-imports` rule bars `lib/supabase` and `lib/api/*` (types excepted) from `components/{group,checkin,goals,widgets,viz,motion}`, so a preview cannot write.

## 8. Visual identity and motion

`theme.ts` gains semantic tokens: soil, sprout, harvest, pending, neutral, and motion durations. Goal misses use neutral colour, never error red.

| Event | Motion (under 1 s, user-triggered only) | Reduced motion |
|---|---|---|
| Check-in | Seed opens into a sprout; the member's plot grows | Final sprout and status text |
| Complete | Sprout grows; today's calendar cell fills | Final state |
| Add | Segment fills; "+N" rises; extra becomes a sheaf | Totals update |
| Update | Value counts to the new figure; line draws the new point | Value replaces |
| Milestone achieved | One harvest burst | Static harvest badge and announcement |
| Streak extends | One leaf unfurls | Count updates |
| Encourage | Small pop | Filled icon |

`motion/useReducedMotion` reads `prefers-reduced-motion`; a global CSS rule also collapses transitions. Animations use transform and opacity, never loop, never block input, and do not replay on reload.

## 9. Accessibility

- One `h1` (hidden, via `PageHeading`); each region and goal is a labelled section with headings.
- Selection tiles are real radio or checkbox inputs with visible focus.
- Every action works by keyboard; touch targets are at least 44 px.
- State is never shown by colour or animation alone.
- `motion/LiveAnnouncer` announces results; focus stays on the control, or moves to the new state if the control disappears.
- Text contrast meets WCAG AA; layout works at 320 px and 200% zoom.

## 10. Backend additions needed (D1)

One additive migration, `20261203007000_redesign_history_reads.sql`, read-only, local only, with PGlite and API tests.

| Change | Why |
|---|---|
| `get_goal_history` adds `goal` (the goal item, evaluated no later than `archived_at`) and, for shared goals, `members: [{member_id, display_name, is_you}]` | The history read takes a `user_id` that no read currently provides, and returns no goal header |
| `creator` on goal items adds `member_id` | Two members with the same display name would otherwise merge |
| New `list_archived_goals(group_id)` | Archived goals and finished campaigns disappear from every read |
| New `get_check_in_history(group_id, from_date, to_date)`: per period, own outcome and the group result | Past check-in periods have no read |

Exposing member ids to fellow members matches the existing legacy history view. No write, table, or policy changes.

## 11. Tests

| Kind | Location | Covers |
|---|---|---|
| Unit (`node --test`) | `tests/unit/` (`npm run test:unit`, added to CI) | `compose`, `packTiles`, formatting, clock, error mapping, preview samples |
| Contract fixtures | `supabase/tests/export-fixtures.mjs` writes JSON for the 07 scenarios from PGlite into `browser-tests/fixtures/`; CI fails if they drift | Types, unit tests, and mocked browser tests use real shapes |
| Browser, mocked | `browser-tests/smoke.mjs`, rewritten on the fixtures | Composition by scenario, widths 360 and 1280, reduced motion, keyboard, `axe-core` |
| Browser, local stack | `browser-tests/local.mjs`, extended | Real writes and reloads (TD-06) |
