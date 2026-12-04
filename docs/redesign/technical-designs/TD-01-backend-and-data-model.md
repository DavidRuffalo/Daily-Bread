# TD-01 — Backend and data model

**Status:** Revision 2, approved 2026-12-03, including the Q4 refinement. M1–M7 are implemented on `redesign/backend-foundation` (increment 2, M6–M7, approved as a local checkpoint on 2026-12-03) and none is applied to hosted; see §15 for adjustments.
**Base revision:** `main` at `89e2904`. All file paths below refer to this revision.
**Specification:** `docs/redesign/ux/07-configuration-logic-and-group-composition.md` (frozen, md5 `161dc74f…`).
**Companion:** [TD-02](TD-02-accountability-and-progress-engine.md) owns time, periods, credit, evaluation, streaks, locking, and the 27-scenario trace. TD-01 defines what is stored and who may touch it; TD-02 defines what it means.

**Labels:** **[O]** observed in the repository · **[R]** technical recommendation · **[A]** assumption · **[Q]** open question.

**Revision 2 changes** (review of 2026-12-03):
- Individual and collective targets are versioned independently (§4.6).
- Versions record their actual activation instant (§4.3).
- One-time individual attainment is stored (§4.8).
- Quick check-ins carry no text (Q1).
- A uniform idempotency contract (§6.4).
- Draft-window editing (§7.1) and precise correction rules (§7.3).
- Simplified cutover and recovery, because hosted data is disposable (§8.3, §10).
- Tables repaired.

## 1. Scope and non-goals

In scope:
- schema, constraints, relationships, and versioning;
- the access matrix and RPC contracts, including idempotency;
- legacy mapping and cutover;
- migration files (§9);
- environments, inspection, and recovery.

Not in scope:
- UI, editors, and widget visuals (TD-03/04);
- feed presentation (TD-05);
- increment detail and demo fixtures (TD-06);
- notifications, absences, moderation, post editing, DMs, and the 04 backlog.

## 2. Design principles

1. **[R] Extend the existing architecture.** Postgres is the single authority. Every write goes through a `security definer` RPC with `search_path = ''`, an explicit `auth.uid()` check, and EXECUTE granted to `authenticated` only. Every existing migration follows this pattern [O].
2. **[R] Additive and simple.** Existing tables, rows, and RPCs are left in place and keep working. The hosted data is disposable development data (human statement, 2026-12-03). Compatibility therefore means not breaking the existing schema or tests; there is no translation layer for old clients.
3. **[R] Facts are append-only; expectations are versioned.** Activity, credits, posts, and membership spans are recorded at server time. Changes to schedules, modes, thresholds, and recurring targets start at a period boundary, so closed periods stay stable (TD-02 §8.4).
4. **[R] New tables are not directly readable.** RLS is enabled with no policies and no grants. Clients read through view-model RPCs. This also hides membership rows, which today are visible only for the caller's own row [O].
5. **[R] Idempotent writes** follow one contract (§6.4).
6. **[R] Same error vocabulary** as `CheckInForm.tsx` and `WeeklyCheckIn.tsx` [O]:
   - `42501`: not allowed;
   - `22023`: invalid input, with `detail` set to a machine-readable key;
   - `PT409`: conflict, with `detail` set to a machine-readable key.

## 3. Decision status

| ID | Decision | Status |
|---|---|---|
| H1 | Canonical specification in `docs/redesign/ux/` | Approved, done. The untracked `docs/Daily Bread Design Documents/` folder still holds a stale 07 draft (md5 `7d667a0c…`); delete it or keep it out of commits. |
| H2 | Deadline unconfirmed; scope not reduced | Approved |
| H3 | Keep configured zones; otherwise `America/Chicago` | Approved (§8.1) |
| H4 | Legacy check-in mapping | Approved (§8.1) |
| H5 | Legacy check-ins become attributed posts; no fabricated credit or streaks | Approved (§8.2) |
| H6 | Legacy `status` displayed, not collected | Approved (§8.2) |
| H7 | Schedule, mode, or threshold change starts at the next boundary; question wording applies immediately | Approved (TD-02 §10) |
| H8 | Revocation, source archive, and corrections | Approved (§7.2–§7.4) |
| Q1 | Quick check-in is textless; written engagement goes through posts and replies | Approved (TD-02 §5) |
| Q2–Q8, Q10–Q12 | As recommended | Approved; see §13 for the technical refinements to Q3 and Q4 |
| Q9, A3 | Personal goals are visible to all current members and controlled only by their creator | Approved |

## 4. Schema

All new tables live in `public`; all new functions live in `private`. Text is normalized with the existing `private.trim_name` [O].

**Numeric rule.** Every quantity column is `numeric`, constrained by `abs(x) < 1e12 and x = round(x, 4)`. The `abs` comparison rejects `NaN` and `±Infinity` while allowing zero and negative values where 07 permits them.

### 4.1 `groups`: new columns

| Column | Type and default | Constraint | Purpose |
|---|---|---|---|
| `description` | `text not null default ''` | trimmed, at most 500 characters | 07 §2 |
| `icon_key` | `text not null default 'sprout'` | matches `^[a-z0-9-]{1,40}$` | Bundled icon set (H10, TD-04) |
| `banner_key` | `text not null default 'default'` | same pattern | Bundled banner (H10) |
| `banner_focus_y` | `smallint not null default 50` | 0–100 | Responsive crop focus |
| `time_zone` | `text not null default 'America/Chicago'` | validated against `pg_timezone_names` in RPCs | Group zone; immutable after creation (07 §2) |
| `check_in_widgets` | `text[] not null default '{participation_current}'` | subset of the check-in widget keys (§4.12) | Presentation only, so not versioned |
| `personal_goals_allowed` | `boolean not null default false` | none | 07 §2 |
| `featured_goal_id` | `uuid null`, references `goals`, on delete set null | must be an active shared goal or campaign (checked by RPC) | 07 §7; added in M6 |
| `config_revision` | `integer not null default 1` | greater than 0 | Optimistic concurrency |
| `creation_digest` | `text null` | none | md5 of the normalized creation config, for retries (§6.4) |

Reused [O]:
- `name`, with the validation from `rename_group`.
- `check_in_prompt`, which becomes the **guided question**. It is ignored in quick mode and keeps its NOT NULL default.
- `created_by` and `created_at`.

### 4.2 `group_membership_spans`

```text
id         bigint generated always as identity primary key
group_id   uuid not null references groups(id) on delete cascade
user_id    uuid not null references auth.users(id) on delete cascade
joined_at  timestamptz not null
left_at    timestamptz null   check (left_at is null or left_at >= joined_at)
unique (group_id, user_id) where left_at is null
index (group_id, joined_at)
```

**[R] Maintained by triggers on `group_members`.** An `after insert` trigger opens a span; an `after delete` trigger sets `left_at` to `clock_timestamp()` (never before `joined_at`) on the open span, so a departure that waited across a boundary cannot rewrite the finished period. `create_group`, `join_group_by_invite`, and `leave_group` stay unchanged [O].

**Backfill:** one open span per existing membership. Past departures are unrecoverable and are not invented.

### 4.3 `group_check_in_versions`

```text
group_id         uuid not null references groups(id) on delete cascade
version          integer not null check (version > 0)
effective_from   timestamptz not null   -- a boundary of this version's schedule (TD-02 §2)
activated_at     timestamptz not null   -- the actual instant the expectation began
schedule         text not null check (schedule in ('daily','weekly','weekdays'))
weekday_mask     smallint null check (weekday_mask between 1 and 127)   -- bit 0 = Monday … bit 6 = Sunday
mode             text not null check (mode in ('quick','guided'))
group_threshold  smallint not null default 100 check (group_threshold between 1 and 100)
created_by       uuid null references auth.users(id) on delete set null
created_at       timestamptz not null default now()
primary key (group_id, version)
unique (group_id, effective_from)
check ((schedule = 'weekdays') = (weekday_mask is not null))
check (activated_at >= effective_from)
```

**`effective_from` versus `activated_at`.**
- Version 1 (creation or cutover) has `effective_from` = the start of the period containing the activation instant, and `activated_at` = that instant.
- That first period is therefore **partial**: success counts, and an unmet result is neutral. Creation and cutover never create retroactive obligations (TD-02 §3.1).
- Later versions start exactly at a future boundary, with `activated_at = effective_from`.

**Default version.** A trigger `after insert on groups` creates version 1 as daily, quick, at 100%. This covers groups created by the legacy `create_group`. `create_group_with_config` then rewrites version 1 in the same transaction; that is the only in-place update a version ever receives.

**Pending versions.** Rows with `effective_from > now()` are pending. A later save replaces or deletes a pending row (TD-02 §10).

### 4.4 `check_in_credits`

```text
group_id     uuid not null references groups(id) on delete cascade
user_id      uuid not null references auth.users(id) on delete cascade
period_date  date not null
version      integer not null
opens_at     timestamptz not null
closes_at    timestamptz not null   check (opens_at < closes_at)
source       text not null check (source in ('check_in','check_in_answer','goal_activity','post','reply'))
source_id    uuid not null
credited_at  timestamptz not null
primary key (group_id, user_id, period_date)
foreign key (group_id, version) references group_check_in_versions(group_id, version)
```

Credits are materialized at write time, so the primary key guarantees exactly one per member and period (07 §3). A quick check-in has no other record: its credit row is the fact, with `source = 'check_in'`.

### 4.5 `goals`

```text
id                 uuid primary key
group_id           uuid not null references groups(id) on delete cascade
kind               text not null check (kind in ('goal','linked_campaign','independent_campaign'))
scope              text not null check (scope in ('shared','personal'))
owner_user_id      uuid null references auth.users(id) on delete cascade
source_goal_id     uuid null references goals(id) on delete restrict
name               text not null                    -- trim_name, 1–80
method             text not null check (method in ('complete','add','update'))
rhythm             text null check (rhythm in ('daily','weekly','every_30_days','one_time'))            -- individual timeline
collective_rhythm  text null check (collective_rhythm in ('daily','weekly','every_30_days','one_time')) -- collective timeline
participation      text not null check (participation in ('individual','collective','both'))
personalized       boolean not null default false
unit               text null                        -- trimmed, 1–40
direction          text null check (direction in ('increase','decrease'))
response_mode      text not null default 'none' check (response_mode in ('none','optional','required'))
response_prompt    text null                        -- 1–300; null means generated from the name
deadline_date      date null
anchor_date        date not null                    -- group-local activation date
activated_at       timestamptz not null
achieved_at        timestamptz null                 -- one-time collective target reached
archived_at        timestamptz null
sort_order         integer not null
widgets            text[] not null default '{}'
revision           integer not null default 1 check (revision > 0)
creation_digest    text not null
created_by         uuid not null references auth.users(id) on delete cascade
created_at         timestamptz not null default now()
```

Table checks encode the compatibility rules of 07 §4:

| Rule | Check |
|---|---|
| Personal ownership | `scope = 'personal'` exactly when `owner_user_id` is set |
| Personal shape | a personal goal is a `goal` with individual participation and no personalization |
| Campaign source | `kind = 'linked_campaign'` exactly when `source_goal_id` is set |
| Campaign shape | a campaign is shared, collective, and has `collective_rhythm = 'one_time'` (Q8) |
| Timelines | individual: `rhythm` set and `collective_rhythm` null; collective: the reverse; both: both set |
| No collective Update | `method = 'update'` requires individual participation |
| Units | `unit` is set exactly when the method is `add` or `update` |
| Direction | `direction` is set exactly when the method is `update` |
| Personalized | requires individual or both participation, and either a method other than `complete` or a `weekly` or `every_30_days` rhythm |
| Deadline | allowed only if some timeline is `one_time`, and `deadline_date >= anchor_date` |
| Prompt | `response_mode = 'none'` requires `response_prompt` to be null |

A linked campaign's `method` and `unit` are copied from its source, and the RPC checks they match. The source must be an active shared `goal` whose method is `complete` or `add`.

Indexes: `(group_id, scope, archived_at)`, `(source_goal_id)`, `(owner_user_id)`.

### 4.6 `goal_target_versions`: one series per timeline

```text
goal_id          uuid not null references goals(id) on delete cascade
timeline         text not null check (timeline in ('individual','collective'))
version          integer not null check (version > 0)
effective_from   timestamptz not null
target           numeric not null
group_threshold  smallint null check (group_threshold between 1 and 100)
created_by       uuid null references auth.users(id) on delete set null
created_at       timestamptz not null default now()
primary key (goal_id, timeline, version)
unique (goal_id, timeline, effective_from)
check ((timeline = 'individual') = (group_threshold is not null))
```

A goal has an `individual` series when it has an individual timeline and a `collective` series when it has a collective timeline. Each series changes at its own timeline's boundaries (TD-02 §10). Example: a weekly individual target and a 30-day collective target change independently, as do a daily individual target and a one-time collective target. Bounds that depend on the method are enforced by `private.validate_goal_definition` (TD-02 §13).

### 4.7 `goal_member_targets`

```text
goal_id         uuid not null references goals(id) on delete cascade
user_id         uuid not null references auth.users(id) on delete cascade
effective_from  timestamptz not null
target          numeric not null
created_at      timestamptz not null default now()
primary key (goal_id, user_id, effective_from)
```

This table holds personalized targets for the individual timeline only.

### 4.8 `goal_member_achievements`: one-time individual attainment

```text
goal_id      uuid not null references goals(id) on delete cascade
user_id      uuid not null references auth.users(id) on delete cascade
achieved_at  timestamptz not null
activity_id  uuid null references goal_activity(id)   -- null when a target change caused it
primary key (goal_id, user_id)
```

Rows are written once, under the goal lock, by `record_goal_activity` or by a one-time target change (TD-02 §6.4). Storing the row makes "finish on first attainment" (07 §4) permanent and stable when targets change later.

### 4.9 `goal_activity`

```text
id               uuid primary key   -- client request id
goal_id          uuid not null references goals(id) on delete cascade
group_id         uuid not null references groups(id) on delete cascade
user_id          uuid not null references auth.users(id) on delete cascade
kind             text not null check (kind in ('complete','incomplete','add','update'))
amount           numeric null
local_date       date not null
occurred_at      timestamptz not null   -- server clock
dedupe_key       text null              -- TD-02 §6.2
response         text null              -- 1–1000
response_prompt  text null
voided_at        timestamptz null
voided_by        uuid null references auth.users(id) on delete set null
created_at       timestamptz not null default now()
check ((kind in ('add','update')) = (amount is not null))
check (kind <> 'add' or amount > 0)
check (response_prompt is null or response is not null)
unique (goal_id, user_id, dedupe_key) where dedupe_key is not null and voided_at is null
index (goal_id, occurred_at), (group_id, user_id, occurred_at)
```

### 4.10 `community_posts`

```text
id           uuid primary key          -- client request id; server-generated for celebrations
group_id     uuid not null references groups(id) on delete cascade
kind         text not null check (kind in ('post','reply','check_in_answer','celebration'))
author_id    uuid null references auth.users(id) on delete cascade
author_name  text null                 -- snapshot, as check_ins.author_name [O]
parent_id    uuid null references community_posts(id) on delete cascade
body         text null
prompt       text null                 -- guided question snapshot
period_date  date null
goal_id      uuid null                 -- foreign key to goals added in M6
created_at   timestamptz not null
check ((kind = 'reply') = (parent_id is not null))
check (kind = 'celebration' or (author_id is not null and author_name is not null and body is not null))
check (kind <> 'celebration' or (author_id is null and goal_id is not null and body is null))
check ((kind = 'check_in_answer') = (period_date is not null))
check ((period_date is null) = (prompt is null))
unique (group_id, author_id, period_date) where kind = 'check_in_answer'
unique (goal_id) where kind = 'celebration'
index (group_id, created_at desc, id desc), (parent_id, created_at)
```

- A `check_in_answer` exists only in guided mode (Q1).
- Replies attach to a top-level post in the same group.
- Posts are never edited or deleted (Q12).
- Goal responses, shared or personal, stay on `goal_activity` and never create posts (07 §4; A3).

### 4.11 `community_reactions` and `community_pins`

```text
community_reactions
  post_id     uuid not null references community_posts(id) on delete cascade
  user_id     uuid not null references auth.users(id) on delete cascade
  kind        text not null check (kind in ('encourage'))
  created_at  timestamptz not null default now()
  primary key (post_id, user_id, kind)

community_pins
  group_id    uuid not null references groups(id) on delete cascade
  local_date  date not null
  post_id     uuid not null references community_posts(id) on delete cascade
  expires_at  timestamptz not null   -- next group-local midnight
  pinned_by   uuid null references auth.users(id) on delete set null
  pinned_at   timestamptz not null default now()
  primary key (group_id, local_date)
```

Pins apply to top-level posts only, with at most one pin per group-local day; pinning another post that day replaces it (Q11). Unpinning deletes the pin row, never the post.

### 4.12 Widget keys and compatibility

Only **supporting** widgets are stored. Required interactions follow from the configuration (07 §6).

| Key | Subject | Compatible when | Preselected (07 §6 defaults) |
|---|---|---|---|
| `participation_current` | check-in | always | yes |
| `checkin_streak_personal` | check-in | always | no (every streak starts deselected) |
| `checkin_streak_group` | check-in | always; reveals the threshold control | no |
| `checkin_total_personal` | check-in | always | no |
| `checkin_total_group` | check-in | always | no |
| `completion_calendar` | goal | method `complete` with a recurring individual timeline | yes |
| `goal_streak_personal` | goal | has a recurring individual timeline | no |
| `goal_streak_group` | goal | shared, with a recurring individual timeline or a collective-only recurring collective timeline | no |
| `accomplishments_personal` | goal | method `complete` or `add` | no |
| `accomplishments_group` | goal | shared; method `complete` or `add` | yes for a shared `add` goal |
| `combined_attainment` | goal | shared; individual or both participation; method `complete` or `add` | no |
| `members_meeting_targets` | goal | shared; individual or both participation | no |
| `contribution_breakdown` | goal | collective or both participation, or a linked campaign | yes for collective or both goals, except linked campaigns |
| `measurement_history` | goal | method `update` | yes |
| `progress_history_personal` | goal | has an individual timeline | no |
| `collective_milestone_detail` | goal | collective or both participation | no |

Functions:
- `private.goal_widget_compatible(goal, key)`;
- `private.default_goal_widgets(goal)`, used only at creation.

An incompatible selection is rejected with `22023 incompatible_widgets:<keys>` rather than silently dropped. Group-scoped keys are rejected for personal goals.

### 4.13 Relationships

```text
auth.users ─┬─< group_members >─ groups ─┬─< group_check_in_versions ─< check_in_credits
            ├─< group_membership_spans >─┤
            │                            ├─< goals ─┬─< goal_target_versions (per timeline)
            │                            │          ├─< goal_member_targets
            │                            │          ├─< goal_member_achievements
            │                            │          ├─< goal_activity
            │                            │          └─< goals (linked campaign → source)
            │                            ├─< community_posts ─┬─< community_reactions
            │                            │                    └─< community_posts (replies)
            │                            ├─< community_pins
            │                            └─< check_ins (legacy, unchanged)
            └─ profiles
```

## 5. Authorization

### 5.1 Posture

- **[O]** `groups` and `check_ins` keep their membership SELECT policies, and `group_members` stays readable only for the caller's own row.
- **[R] New tables** have RLS enabled, all privileges revoked from `public`, `anon`, and `authenticated`, and no policies.
- **[R] New `private` functions** are revoked from the API roles.
- **[R] New public RPCs** are `security definer` with `search_path = ''`, revoked from everyone, and granted EXECUTE to `authenticated` only.
- **[O]** No service-role credential exists in the client, and none is needed.

### 5.2 Role × operation matrix

Roles:
- **Anon:** signed out.
- **Out:** signed in, not a member.
- **Former:** has a closed span and no current membership.
- **Mem:** current member.
- **Own:** group owner.
- **Cre:** creator of a personal goal (a member or the owner).

| Operation | Anon | Out | Former | Mem | Own | Notes |
|---|---|---|---|---|---|---|
| `create_group_with_config` | no | yes | yes | yes | yes | The caller becomes owner |
| `validate_group_config` | no | yes | yes | yes | yes | Pure function |
| `get_group_page`, feed, `get_goal_history` | no | no | no | yes | yes | Any goal in the group, including other members' personal goals (Q9) |
| `get_group_config` | no | no | no | no | yes | |
| `update_group_settings` | no | no | no | no | yes | |
| `save_goal`, `archive_goal` on a shared goal or campaign | no | no | no | no | yes | |
| `arrange_goals` (order and feature) | no | no | no | no | yes | |
| Create a personal goal | no | no | no | if allowed | if allowed | The owner follows the same setting (A1) |
| View another member's personal goal | no | no | no | yes | yes | Definition, targets, timeline, progress, widgets; read-only |
| Configure, select widgets for, or archive a personal goal | no | no | no | Cre only | Cre only | The owner has no authority over it (07 §2) |
| `set_my_goal_target` | no | no | no | yes | yes | Only on personalized shared goals |
| `record_goal_activity` on a shared goal or independent campaign | no | no | no | yes | yes | |
| `record_goal_activity` on a personal goal | no | no | no | Cre only | Cre only | |
| `record_goal_activity` on a linked campaign | no | no | no | no | no | `PT409 log_on_source_goal` |
| `void_goal_activity` | no | no | no | author only | author only | Rules in §7.3 |
| `check_in`, `create_post`, `set_reaction` | no | no | no | yes | yes | |
| `pin_post`, `unpin_post` | no | no | no | no | yes | |
| Legacy RPCs | unchanged | | | | | [O] |

**Guards against escalation [R]:**
- The group is derived from the target row, never from a client-supplied pair.
- Membership is checked against the current `group_members` row.
- No RPC writes `role`.
- Every cross-row reference (feature, source, parent, pin) must belong to the same group.

## 6. RPC contracts

### 6.1 Writes

| RPC | Parameters | Behavior | Errors (detail keys) |
|---|---|---|---|
| `create_group_with_config` | `group_id`, `config jsonb` | Validates the config and resolves the zone (§6.3). Inserts the group, owner membership (with its span), check-in version 1 with `activated_at` set to the current time, and the goals (once M6 exists) with target versions. Stores `creation_digest`. | `22023` with a JSON error list; `PT409 request_reused` |
| `validate_group_config` | `config jsonb` | Stable function returning `{valid, errors: [{path, code}]}`. Writes nothing. | none |
| `update_group_settings` | `group_id`, `expected_revision`, `patch jsonb` | Owner only. Identity, widgets, permission, and question wording apply immediately. Schedule, mode, and threshold create or replace a pending version (TD-02 §10). | `42501`; `22023 question_required`; `PT409 config_changed` |
| `save_goal` | `goal_id`, `group_id`, `expected_revision` (null when creating), `definition jsonb` | Creates the goal (activation at the current time) or edits it under §7.1. Target changes are versioned per timeline (TD-02 §10). | `42501`; `22023 …`; `PT409 goal_changed`, `goal_definition_locked`, `target_locked`, `personal_goals_disabled`, `request_reused` |
| `archive_goal` | `goal_id`, `expected_revision` | Sets `archived_at` and clears the feature. Archiving a campaign ends it with no celebration. | `PT409 goal_has_active_sprint` |
| `arrange_goals` | `group_id`, `expected_revision`, `ordered_goal_ids`, `featured_goal_id` | Owner only. The ids must be exactly the active shared goals and campaigns. | `22023 goal_set_mismatch`; `PT409 config_changed` |
| `set_my_goal_target` | `goal_id`, `target` | Personalized goals only. Timing in TD-02 §10. | `22023 target_out_of_bounds`; `PT409 not_personalized`, `target_locked` |
| `check_in` | `group_id`, `request_id`, `expected_period_date`, `answer` (null in quick mode), `expected_question` | TD-02 §5 | `22023 answer_required`, `answer_not_accepted`; `PT409 no_open_period`, `period_changed`, `question_changed`, `already_answered`, `request_reused` |
| `record_goal_activity` | `goal_id`, `request_id`, `expected_local_date`, `kind`, `amount`, `response`, `expected_prompt` | TD-02 §6 | `22023 response_required`, `invalid_amount`; `PT409 date_changed`, `already_completed`, `goal_closed`, `log_on_source_goal`, `prompt_changed`, `request_reused` |
| `void_goal_activity` | `activity_id` | Rules in §7.3 | `PT409 correction_window_closed` |
| `create_post` | `group_id`, `request_id`, `body`, `parent_id` | Creates a post or reply; grants quick-mode credit (TD-02 §5) | `22023 invalid_body`, `invalid_parent`; `PT409 request_reused` |
| `set_reaction` | `post_id`, `kind`, `active` | Sets the reaction state | `22023` |
| `pin_post`, `unpin_post` | `post_id`; `group_id` | Owner only; pins for the current group-local date | `22023 invalid_post` |

### 6.2 Reads

| RPC | Returns (shapes in TD-02 §11) | Access |
|---|---|---|
| `get_group_page(group_id)` | Identity, viewer permissions, server time, zone, and local date; check-in state and selected widgets; shared goals and campaigns in order with the featured flag; every current member's personal goals, each with `creator` and `can_participate` (true only for the creator); the active pin | Mem, Own |
| `get_group_config(group_id)` | Editable configuration, current and pending versions, and revisions | Own |
| `get_community_feed(group_id, before_created_at, before_id, page_size)` | `community_posts` with replies and reactions, merged with legacy `check_ins` as `legacy_check_in` items (status, question, weekly period). Keyset paginated. | Mem, Own |
| `get_goal_history(goal_id, from_date, to_date, user_id)` | Daily records and period outcomes. For a shared goal: the requested member (default: the caller) plus group aggregates. For a personal goal: always the creator's records, with no aggregates. | Mem, Own |
| `get_my_groups_overview()` | Per membership: name, icon, role, the current group-local check-in period, my credit, and credited versus eligible counts | Signed in |

`get_my_groups_overview` replaces the browser-zone calculation in `useGroupActivity` and `GroupCard` [O] (TD-00 C6).

### 6.3 Creator time zone

The client sends `Intl.DateTimeFormat().resolvedOptions().timeZone`. The server accepts it if it appears in `pg_timezone_names` (excluding `posix/` and `right/`, as in the existing weekly RPC [O]). Otherwise it stores `America/Chicago` and returns `time_zone_fallback: true` (Q10).

### 6.4 Idempotency contract

General rules:
- Request ids are client-generated UUIDs. The client creates a new id whenever the user changes the payload, and whenever it receives `period_changed` or `date_changed`. This matches the current `CreateGroupForm` and `CheckInForm` [O].
- Payloads are compared after the same normalization the write applies: trimmed text, numeric values, and null treated the same as absent.
- The lookup for a committed retry runs **after** authorization, so a former member's retry gets `42501`. The existing weekly RPC orders checks the same way [O].
- A committed retry returns the original record together with the **current** state.

| RPC | Key | Committed retry, same payload | Same key, different payload | Successful no-op | Retry after a period or day boundary |
|---|---|---|---|---|---|
| `create_group_with_config` | `group_id` | Returns the group if the creator and `creation_digest` match | `request_reused` | none | not applicable |
| `save_goal` (create) | `goal_id` | Returns the goal if the creator and `creation_digest` match | `request_reused` | none | Activation is the original commit time |
| `save_goal` (edit), `update_group_settings`, `arrange_goals`, `set_my_goal_target` | Values | If the stored or pending values already equal the request, success with the current revision, even when the revision is stale (the `rename_group` pattern [O]) | Stale revision with differing values gives `*_changed` | Yes | Effective times were fixed by the original commit |
| `check_in` (quick) | `request_id` and `expected_period_date` | A credit whose `source_id` matches is returned | not applicable | Already credited by another action: success with `credited: true`; nothing stored | No matching record and a different current period: `period_changed` |
| `check_in` (guided) | `request_id` (the answer post id) | Body and question must match; returns the original answer even after its period closes | `request_reused` | none | Uncommitted: `period_changed` |
| `record_goal_activity` | `request_id` and `expected_local_date` | The activity, matched on goal, kind, amount, and response | `request_reused` | A duplicate completion gives `already_completed`, consistently for that local date | Uncommitted and the date differs: `date_changed` |
| `void_goal_activity` | `activity_id` | Already voided: success | not applicable | Yes | Window rule checked at commit |
| `create_post` | `request_id` | Group, parent, and body must match | `request_reused` | none | The post is stamped at commit; credit goes to the period current at commit |
| `set_reaction`, `pin_post`, `unpin_post`, `archive_goal` | Target state | Success | not applicable | Yes | The pin applies to the local date at commit |

The `expected_period_date` and `expected_local_date` parameters extend the existing `expected_opens_at` check in `submit_weekly_check_in` [O]. They ensure a delayed or retried request is never credited to a different period from the one the member saw.

### 6.5 Locking

Every RPC follows the single lock order in TD-02 §12.

## 7. Goal lifecycle

### 7.1 Editing

| Phase | Definition fields (method, rhythms, participation, unit, direction, personalized, deadline, source) | Targets and thresholds | Name, prompt, widgets, order, feature, response mode |
|---|---|---|---|
| **Draft**: no activity and no closed evaluation period | Edited in place, keeping the same activation | Edited in place (version 1) | Editable |
| **Active** | Locked (`goal_definition_locked`); archive and recreate instead | Versioned per timeline (TD-02 §10) | Editable. A response-mode change applies to records made afterwards. |

Q4 as approved locks definitions after the first activity. **Technical refinement:** they also lock once any evaluation period has closed. Otherwise an edit could change the identity of already-closed periods (TD-02 §8.4). In practice a goal stays freely editable during its first period, which covers fixing a goal that was just created.

### 7.2 Linked campaigns (H8)

- Source definition fields are locked once the source is active.
- Source target edits never change the sprint, whose target is independent.
- Archiving a source that has an active sprint is rejected (`goal_has_active_sprint`).
- Archiving a sprint ends it unsuccessfully; history is kept.

### 7.3 Activity correction (H8)

`void_goal_activity` succeeds only when **every** condition below holds when it commits:
1. The caller authored the record. If it is already voided, the call succeeds as a no-op.
2. The record's individual window is still open. For a recurring timeline, its period has not closed. For a one-time timeline, the window is open and the author has no `goal_member_achievements` row for the goal.
3. The record's collective window is still open. For a recurring timeline, its collective period has not closed. For a one-time timeline, `goals.achieved_at` is null and the window is open.
4. Every linked campaign whose window contains the record is unachieved and open.

Effect: the record gets `voided_at`, and every calculation excludes it. **Credit is kept**, because participation happened (07 §1). For Update goals, recording a new value is the normal correction.

### 7.4 Personal-goal permission revoked (H8)

Existing personal goals stay visible to members and usable by their creators. New personal goals cannot be created. Creators can still archive their own.

### 7.5 Membership effects

- A former member's goals and contributions are retained.
- Their personal goals are hidden from the group while they are not a member, and reappear if they rejoin (A3).
- Account deletion cascades, as it does today [O]. This is an administrative exception (TD-02 §8.4).

## 8. Legacy data and cutover

### 8.1 Configuration mapping (H3, H4)

The mapping is evaluated once at the backfill migration's transaction time `t0`.

| Legacy state | `groups.time_zone` | Version 1 schedule | Version 1 mode |
|---|---|---|---|
| Weekly row with `starts_at` set, and `pauses_at` null or after `t0` | The schedule's zone | weekly | from the prompt |
| Weekly row otherwise (paused or cancelled) | The schedule's zone | daily | from the prompt |
| No weekly row | `America/Chicago` | daily | from the prompt |
| `check_in_prompt` differs from the default text | none | none | guided; the question is the existing prompt |
| `check_in_prompt` equals `'Share how you are doing with your goals.'` | none | none | quick |

Version 1 gets `effective_from` = the start of the period containing `t0`, and `activated_at = t0`. The cutover period is therefore partial (§4.3). Other settings take their defaults.

### 8.2 Legacy history (H5, H6)

- `check_ins` rows are not changed.
- `get_community_feed` shows them read-only as `legacy_check_in` items (Q6).
- They create no credits, no periods, and no goal facts.

### 8.3 Cutover, legacy writes, and stale clients

Because hosted data is disposable, the cutover is deliberately simple:

1. Review the PR with the migrations and the UI, and wait for CI (PGlite suites) to pass.
2. **With approval**, apply the migrations to hosted from the reviewed commit.
3. Run the read-only validation (§9).
4. Merge, so Pages deploys the new UI.
5. Smoke-test.

Pages deploys only the frontend; migrations are never applied automatically [O]. The new UI is therefore never live before its schema.

- **Legacy writes.** Between steps 2 and 4, and from stale browser tabs afterwards, the old UI keeps working because legacy RPCs are untouched [O]. Its writes become legacy posts with no credit (A2). No compatibility layer is built. Users fix a stale tab by reloading.
- **Missing schema.** If the new UI ever loads before its schema, it should show an "updating" message when an RPC is missing (`PGRST202`). This reuses the existing missing-view fallback idea in `useGroupCheckIns` [O]; it belongs to TD-03.
- **Not a rollback.** Redeploying the old frontend cannot show redesign data, so it is not part of recovery (§10.3).
- **Cleanup.** Retiring the legacy write RPCs is deferred, because it would also retire existing test suites.

## 9. Migration plan (M1–M7 created; none applied to hosted)

Timestamps are assigned at implementation and must sort after `20261202040000`. Each file is wrapped in `begin; … commit;` [O].

| # | Increment | File | Contents |
|---|---|---|---|
| M1 | 1 | `20261203000000_redesign_groups_and_membership.sql` | §4.1 columns (except `featured_goal_id`), zone backfill, §4.2 spans with triggers and backfill |
| M2 | 1 | `20261203001000_redesign_period_engine.sql` | Time and period functions (TD-02 §2–§3) |
| M3 | 1 | `20261203002000_redesign_check_in.sql` | §4.3 and §4.4, the default-version trigger, the H4 backfill |
| M4 | 1 | `20261203003000_redesign_community.sql` | §4.10 and §4.11 (`goal_id` without its foreign key) |
| M5 | 1 | `20261203004000_redesign_check_in_rpcs.sql` | `create_group_with_config` and `validate_group_config` (no goals yet), `update_group_settings`, `check_in`, `create_post`, `set_reaction`, pins, `get_group_page` (check-in part), `get_community_feed`, `get_my_groups_overview` |
| M6 | 2 | `20261203005000_redesign_goals.sql` | §4.5–§4.9, the `featured_goal_id` and `community_posts.goal_id` foreign keys, widget functions |
| M7 | 2 | `20261203006000_redesign_goal_rpcs.sql` | Goal writes and reads; `create or replace` of the M5 functions to add goals |

**Preflight checks** (read-only; Step A in §10.2):
- applied versions equal the 13 current files;
- the new table names are free;
- every group has exactly one owner.

**Post-apply validation** (read-only):
- legacy row counts are unchanged;
- each group has exactly one version;
- the number of spans equals the number of memberships;
- the counts of mapped schedules and modes match the legacy rows.

## 10. Environments, inspection, and recovery

### 10.1 Isolated development

| Env | What | Use |
|---|---|---|
| E0 | PGlite in memory (`npm test --prefix supabase/tests`); exists and runs in CI [O] | Every migration from scratch; access, algorithm, idempotency, and upgrade suites |
| E1 | Disposable native Postgres on 127.0.0.1 (`npm run test:concurrency`); exists [O] | Lock and race tests (TD-02 §12) |
| E2 | Local Supabase stack ([`supabase/config.jsonc`](../../../supabase/config.jsonc)), loopback only, with the app run by `npm run dev:local` | Real Auth and persistence, the real-persistence browser test, demo fixtures. Approved and set up; see [local development](../local-development.md). |
| E4 | Hosted project | Apply only with approval |

Repeatability: E0 rebuilds the whole schema from the migrations on every run, and CI runs it on every PR [O].

### 10.2 H11: hosted read-only inspection (awaiting approval; not run)

**Project.**
- `.env.local` points to project ref **`ozbrlldzchfxqohjrayg`** [O]; only the URL host was read.
- The deployed site's bundle uses the same ref (checked 2026-12-03). The steps for this inspection and the upgrade are in [deploy.md](../deploy.md).

**Command** (the CLI form the team already uses, from `supabase/README.md` [O]):

```sh
npx supabase login
npx supabase db query --remote=ozbrlldzchfxqohjrayg --file <scratch>/inspect-a.sql --yes
```

`inspect-a.sql` is one read-only `SELECT`. It returns counts only, never names, emails, or content.

```sql
select jsonb_build_object(
  'migrations', (select jsonb_agg(version order by version) from supabase_migrations.schema_migrations),
  'counts', jsonb_build_object(
    'auth_users',    (select count(*) from auth.users),
    'groups',        (select count(*) from public.groups),
    'group_members', (select count(*) from public.group_members),
    'check_ins',     (select count(*) from public.check_ins)),
  'groups_without_exactly_one_owner', (select count(*) from public.groups g where
      (select count(*) from public.group_members m where m.group_id = g.id and m.role = 'owner') <> 1),
  'redesign_names_taken', (select jsonb_agg(n) from unnest(array['group_membership_spans','group_check_in_versions',
      'check_in_credits','goals','goal_target_versions','goal_member_targets','goal_member_achievements',
      'goal_activity','community_posts','community_reactions','community_pins']) n
      where to_regclass('public.' || n) is not null)
);
```

If the result shows missing or extra migrations, the recommended fix is an approved reset (§10.3) rather than custom reconciliation.

### 10.3 Recovery

| Situation | Response |
|---|---|
| A migration file fails on hosted | That file's transaction rolls back. Earlier files stay applied and are harmless because they are additive. Fix forward with a new reviewed file. The UI is not merged yet. |
| A logic or data bug after apply | Forward-fix with a reviewed migration and/or a UI fix. Never correct data with ad hoc SQL. |
| Drift, a broken state, or a wish to start clean | **With explicit approval:** reset the hosted database, apply all migrations from the repository, and load the demo fixtures (TD-06). [Unknown → verify] whether a reset removes Auth users; if it does, recreate demo accounts in the dashboard with auto-confirm [O `docs/submission-plan.md`]. |
| Backup | Optional: one `npx supabase db dump --data-only` before the first hosted apply, kept privately outside the repository (it contains emails). This is a courtesy copy, not a guaranteed restore, because the data is disposable. |

## 11. Test plan: schema and access

Algorithm, idempotency, and concurrency suites are in TD-02 §14.

**Reused [O]:**
- `run.mjs`; its `verifyRollback` table list is extended with the new tables;
- `auth_fixture.sql` impersonation;
- the `tests/upgrade/` pattern;
- the `run-concurrency.mjs` helpers.

**Unchanged:** all 13 existing suites keep passing, because no legacy object changes.

All suites below exist. Shared-goal authority, cross-group ids, arranging and creation with goals are in `redesign_goal_authority.sql`.

| Suite | Covers |
|---|---|
| `redesign_schema_access.sql` | No direct table access for `anon` or `authenticated`; `private` functions not executable; RPCs callable by `authenticated` only |
| `redesign_config_access.sql` | Owner vs member vs outsider vs former member for settings, goals, arrange, and pins; stale revisions; cross-group ids |
| `redesign_personal_goals_access.sql` | Permission on and off. Every current member can read others' personal goals through `get_group_page` and `get_goal_history`; outsiders and former members cannot. Non-creators, including the owner, get `42501` from `save_goal`, `record_goal_activity`, `void_goal_activity`, and `archive_goal`. `can_participate` is true only for the creator. Personal-goal activity earns credit. Group widgets are rejected and goals are excluded from aggregates. A former member's goals are hidden. Revocation behavior (§7.4). |
| `redesign_membership_spans.sql` | Create, join, leave, rejoin, and cascade triggers; backfill |
| `redesign_community_access.sql` | Posts and replies (same group, top-level parent); reactions grant no credit; pins are owner-only and expire |
| `upgrade/redesign_before.sql` / `_after.sql` | One fixture per §8.1 row plus a departed member. Asserts the mapping, untouched legacy rows, spans, a partial cutover period, and that the legacy RPCs still work. |

## 12. Reuse inventory

| Existing [O] | Reused for |
|---|---|
| The definer-RPC template in `20261202030000_submit_weekly_check_ins.sql` | Every write in §6.1 |
| `private.trim_name` | Name, unit, and prompt normalization |
| Zone validation in `set_weekly_check_in_schedule` | §6.3 |
| The DST guard in `private.weekly_check_in_window` | The period engine (TD-02 §2) |
| The `author_name` and `prompt` snapshots on `check_ins` | Post and activity snapshots |
| The partial unique index `check_ins_one_per_week` | Credit primary key, answer index, dedupe index |
| The expected-value check in `rename_group` | Revisions and value idempotency |
| `expected_opens_at` in `submit_weekly_check_in` | `expected_period_date` and `expected_local_date` |
| `list_group_members` ordering | Participation and personal-goal ordering |
| The `get_weekly_check_in` view-model style | `get_group_page` |
| The SQL, upgrade, and concurrency harnesses | §11 and TD-02 §14 |

## 13. Decision log and remaining items

| ID | Resolution |
|---|---|
| Q2 | Only one-time collective targets celebrate |
| Q3 | Refined for independent timelines. Recurring targets change at the next boundary of their own timeline. One-time targets change immediately unless already achieved (collective: `achieved_at` set; individual: per member). Lowering a target can trigger attainment immediately. A member's first personalized target applies to the current open period; later changes apply from the next period. Changes after a one-time window closes are rejected (`target_locked`). |
| Q4 | Definitions lock after the first activity **or once the first period closes** (technical refinement, §7.1); approved |
| Q5 | Periods outside membership are neutral; a partial period after rejoining is non-punitive |
| Q6 | Legacy items are read-only |
| Q7 | Former members appear as one unnamed row in breakdowns |
| Q8 | Independent campaigns have a collective one-time target only |
| Q10 | An invalid zone falls back to `America/Chicago` |
| Q11 | Top-level pins only, one per local day |
| Q12 | No post editing or deletion |
| A1 | The owner follows `personal_goals_allowed` |
| A2 | Legacy writes after cutover are legacy posts without credit (§8.3) |
| A3 | Approved: personal-goal visibility follows current membership; responses behave like shared-goal responses and never auto-post |

## 14. H9 and H10: backend impact

- **H9.** `validate_group_config` plus the table checks make SQL the authority for validation, testable in PGlite. A frontend test runner is not needed for correctness. `get_goal_history` returns data in a renderer-neutral shape. The decision itself belongs to TD-04.
- **H10.** `icon_key`, `banner_key`, and `banner_focus_y` reference bundled assets. There is no Storage bucket or upload path. Adding uploads later would be an additive change.

## 15. Implementation adjustments

None changes approved product behavior.

### 15.1 Increment 1 (M1–M5)

| Area | Adjustment | Reason |
|---|---|---|
| Read clock | Reads use `clock_timestamp()`, not `statement_timestamp()` | A read could otherwise be timed before an activation its snapshot already contained, showing a new group with no open period |
| Departure time | See §4.2 | Closed-period stability |
| Answer check | Split into two constraints (§4.10) | The combined form accepted a non-answer carrying only a period date |
| `get_group_config` | Delivered in M5 | Settings saves need the revision and pending version |
| Period functions | Recurring functions also take `weekday_mask`; `private.period_for_date`, `private.one_time_window`, and `private.next_check_in_boundary` were added | One implementation for check-ins and later goals |
| Participation widget | Each member has `expected` and `credited` flags | Shows newcomers as not yet expected (TD-02 §9) |
| Local stack file | `supabase/config.jsonc` | The format generated by the pinned CLI (3.5.0) |

**Configuration document** accepted by `validate_group_config` and `create_group_with_config`; `update_group_settings` takes any subset as its patch:

```json
{ "name": "", "description": "", "icon_key": "sprout", "banner_key": "default", "banner_focus_y": 50,
  "time_zone": "America/Denver", "personal_goals_allowed": false,
  "check_in": { "schedule": "daily", "weekday_mask": null, "mode": "quick", "question": null,
                "group_threshold": 100, "widgets": ["participation_current"] } }
```

- `goals` and `featured_goal_id` are described in §15.2.
- A null value means not provided. In a patch it never resets a setting; send `""` or `[]` to clear a description or the widget selection.
- Creation errors put the whole `[{path, code}]` list in `detail`. Update errors put the first code in `detail` and the list in `hint`.
- Further detail keys: `unknown_field`, `invalid_type`, `invalid_patch`, `time_zone_immutable`, `invalid_request`, `invalid_answer`, `invalid_reaction`, `invalid_page`.
- `check_in` returns `{period_date, credited, source, credited_at, answer}`.
- `get_group_page` fills `goals` and `personal_goals` from M7 (§15.2).

### 15.2 Increment 2 (M6–M7)

| Area | Adjustment | Reason |
|---|---|---|
| Source foreign key | `goals.source_goal_id` is `on delete no action`, not `restrict` | Deleting a group must still cascade through sources and their campaigns |
| Source definitions | A source with any linked campaign, archived ones included, is no longer a draft | A campaign's totals depend on the source's method and unit |
| Activity retry | A committed retry succeeds even after the goal is archived | §6.4: the lookup precedes state checks |
| One-time aggregates | Combined attainment and members meeting targets use current members while a one-time window is open. Once its deadline or archiving passes, they keep the members present at that instant; members who have since left are counted in an unnamed `former` entry | A finished result must not change with later joins or departures (TD-02 §8.4) |
| Default prompt | A goal without its own prompt shows `How did "<name>" go?` | Records snapshot the prompt that was answered |
| Existing functions | `private.normalize_group_config` and `private.get_group_page_at` are renamed and wrapped; config, post, and creation views are replaced | M1–M5 files stay unchanged, and configurations without goals keep their creation digest |
| Shared history | `get_goal_history` accepts only a current member as `user_id` | Former members are not named (Q7) |
| History limits | Defaults to the last 366 days; at most 1,100 days and 500 records | Bounds the response |

**Goal definition** accepted by `save_goal` (an edit takes any subset) and by each entry of the creation configuration's `goals`:

```json
{ "kind": "goal", "scope": "shared", "source_goal_id": null, "name": "", "method": "add",
  "participation": "individual", "rhythm": "weekly", "collective_rhythm": null, "personalized": false,
  "unit": "miles", "direction": null, "target": 10, "group_threshold": 100, "collective_target": null,
  "response_mode": "none", "response_prompt": null, "deadline_date": null, "widgets": null }
```

- `kind` is `goal`, `linked_campaign`, or `independent_campaign`. A linked campaign takes its method and unit from its source.
- A null value means not provided; `""` clears `response_prompt` or `deadline_date`. Omitted `widgets` take the 07 §6 defaults on creation.
- Creation configuration entries also need a client `id`, must be shared, and list a linked campaign after its source. `featured_goal_id` names one of them. Their error paths are `goals.N.field`.
- `kind`, `scope`, and `source_goal_id` never change (`goal_definition_locked`).

**Return values.** `save_goal` and `set_my_goal_target` return the goal item (TD-02 §11). `record_goal_activity` returns `{activity, goal, check_in_credited, achieved_goal_ids}`. `void_goal_activity` returns `{activity_id, voided}`, `archive_goal` returns `{goal_id, archived_at, revision}`, and `arrange_goals` returns the group configuration.

**Errors.** `save_goal` puts the first code in `detail` and the `[{path, code}]` list in `hint`. Further detail keys: `deadline_past`, `invalid_source`, `invalid_featured`, `invalid_member`, `invalid_range`, `invalid_kind`, `invalid_response`, `response_not_accepted`. Saving or recording on an archived goal gives `goal_closed`.

### 15.3 History reads (M8)

`20261203007000_redesign_history_reads.sql` implements TD-04 §10. Details settled while building it:

| Topic | Behavior |
|---|---|
| Archived recurring aggregates | The population of an archived goal's last period is taken at the archive instant, so a later departure does not change it (TD-02 §8.4) |
| Archived goal in history | Evaluated at `archived_at`, with no pending targets. `me` is null for a viewer who joined afterwards. The default date range ends on the archive date |
| `get_check_in_history` | Defaults to the last 90 days, at most 1,100. Returns `first_date`, and per period `credited`, the viewer's `outcome`, and the group result |
