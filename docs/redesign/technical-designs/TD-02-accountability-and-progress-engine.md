# TD-02 — Accountability and progress engine

**Status:** Revision 2, approved 2026-12-03. The check-in, period, membership, and community parts are implemented (increment 1), as are goal evaluation, campaigns, goal streaks, aggregates, and goal read models (increment 2, approved as a local checkpoint on 2026-12-03).
**Base revision:** `main` at `89e2904`.
**Specification:** the frozen `docs/redesign/ux/07-configuration-logic-and-group-composition.md`, mainly §3–§5.
**Companion:** [TD-01](TD-01-backend-and-data-model.md) defines the tables, RPCs, access rules, and idempotency contract (TD-01 §6.4).
**Labels:** **[O]** observed in the repository · **[R]** recommendation · **[A]** assumption · **[Q]** question.

**Notation:**
- `E` is the eligible population of a period (§4).
- `#E` is the number of members in `E`.
- `T` is a threshold percentage.
- `required(E, T) = ceil(#E × T / 100)`.

**Revision 2 changes:**
- one lock order for every RPC (§12), fixing the contradiction between §6.1 and §12 in revision 1;
- independent per-timeline targets (§3.2, §10);
- activation versus boundary (§3.1);
- mixed one-time and recurring timelines (§6.2);
- stored one-time attainment and target changes (§6.4, §7.3);
- the full closed-period stability analysis with administrative exceptions (§8.4);
- Q1 applied (§5);
- cross-boundary retries (§5, §6.1);
- new regression and concurrency cases (§14);
- tables rewritten without pipe characters inside cells.

## 1. Scope

This document covers:
- the time basis and period identity;
- expected periods and activation;
- eligibility;
- check-in credit;
- goal activity and evaluation;
- collective targets and campaigns;
- streaks and aggregates;
- expectation changes;
- read models;
- locking and concurrency;
- validation and tests;
- the 27-scenario trace.

**[R] All period and progress math runs in PostgreSQL `private` functions.** The browser does no period arithmetic. This replaces the browser-zone logic in `src/hooks/useGroupActivity.ts` and `src/lib/relativeTime.ts` [O].

## 2. Time basis and period identity

The authoritative inputs are:
- **`groups.time_zone`**: a named IANA zone, immutable.
- **The server clock**: `clock_timestamp()`. Writes take it after every lock is held (§12), as `submit_weekly_check_in` already does [O]. Reads take it after their snapshot, so no visible activation is in their future.

Clients never send timestamps. They send only the period or date they displayed (TD-01 §6.4).

```sql
-- First instant of local date d.
private.local_day_start(d date, zone text) returns timestamptz
  = (d::timestamp) at time zone zone;

-- The local date whose [day_start, next day_start) contains t.
private.local_date_of(t timestamptz, zone text) returns date:
  d := (t at time zone zone)::date;
  if t < private.local_day_start(d, zone) then d := d - 1; end if;
  return d;
```

The guard is the one in `private.weekly_check_in_window` [O]. With it, days form a partition with no gaps or overlaps, even when a DST change skips or repeats a local midnight, and a day may last 23 or 25 hours (07 §5).

**Period identity:**
- A period is identified by its subject (a check-in version, or a goal plus a timeline) and its `period_date`, the local date on which it starts.
- Its window is `[local_day_start(period_date), local_day_start(end_date))`.
- Every viewer sees the same period (scenario 16).

| Timeline | `period_date` for local date `d` | `end_date` |
|---|---|---|
| Daily | `d` | `d + 1` |
| Weekly (Monday start) | `d - (isodow(d) - 1)` | `period_date + 7` |
| Selected weekdays (check-in only) | `d` when the weekday's bit is set in `weekday_mask`; otherwise no period | `d + 1` |
| Every 30 days, anchored at `a` | `a + 30 × floor((d - a) / 30)` when `d ≥ a`; no period before `a` | `period_date + 30` |
| One-time | one window starting at `activated_at` | the earliest of `local_day_start(deadline_date + 1)` and the achievement instant; open-ended if neither exists |

Worked examples:
- **Scenario 13.** With an anchor of 2027-01-15, cycle 1 runs Jan 15–Feb 13 and cycle 2 runs Feb 14–Mar 15.
- **Date-only deadline.** The deadline closes exclusively at the next local midnight.
- **Pins.** A pin's `expires_at = local_day_start(local_date_of(now) + 1)` (scenario 22).

Functions:
- `private.timeline_period_at(rhythm, anchor, zone, t)`
- `private.timeline_periods(rhythm, anchor, zone, from_date, to_date)`
- `private.check_in_period_at(group_id, t)`
- `private.check_in_periods(group_id, from_date, to_date)`

The existing weekly functions are untouched. A regression test asserts that the new weekly periods match them.

## 3. Expected periods and activation

### 3.1 Check-in versions: boundary versus activation

**Expected check-in periods** are the union, over each version `v(i)`, of `v(i).schedule`'s periods whose `opens_at` falls in `[v(i).effective_from, v(i+1).effective_from)`. Every `effective_from` is a boundary of its own schedule (§10), so periods never overlap or get cut short. Unselected weekdays have no period.

**Partial periods.** A period `p` of version `v` is **partial** when `v.activated_at > p.opens_at`. In a partial period, success counts and an unmet result is neutral, for both personal and group streaks.

| Activation | `effective_from` | `activated_at` | Effect |
|---|---|---|---|
| Group creation, daily, at 15:00 | Today 00:00 local | 15:00 | Today is partial: no obligation existed before 15:00 |
| Legacy cutover, weekly, on a Thursday | Monday 00:00 local | Thursday instant | This week is partial; there is no retroactive weekly obligation |
| Legacy cutover, daily | Today 00:00 local | Cutover instant | Today is partial. Legacy check-ins earlier today stay posts without credit (H5); afterwards a member can still earn credit |
| Owner change (H7) | Future boundary | Equal to `effective_from` | Not partial: the expectation was known before its period opened |

Credits can only be created after `activated_at`, because they are stamped at commit time.

### 3.2 Goal timelines

| Goal shape | Individual timeline | Collective timeline |
|---|---|---|
| Individual | `rhythm` (recurring or one-time) | none |
| Collective-only | none | `collective_rhythm` |
| Both | `rhythm` | `collective_rhythm`, evaluated independently (07 §4) |
| Linked campaign | none | one-time window from the campaign's `activated_at`, over the **source** goal's activity |

**Anchors.**
- Shared goals use the goal's `anchor_date` for every participant, whatever their join date.
- A personal goal uses its own anchor.
- Both timelines of one goal share the goal's activation [A].
- Weekly timelines are always Monday-start.

**Partial.** A goal period is partial when `goal.activated_at > opens_at`, for example a goal created midweek (scenario 17).

**Targets.** Targets come from the series of each timeline separately (TD-01 §4.6).

## 4. Membership eligibility

```text
eligible(m, S, E) ⇔ there is a span with joined_at ≤ S and (left_at is null or left_at ≥ E)
```

- **Joining mid-period.** The member is not in that period's population (07 §5; scenario 14).
- **Leaving mid-period.** `left_at < E`, so the member leaves the open period's numerator and denominator (scenario 15).
- **Leaving after close.** `left_at ≥ E`, so closed populations are unchanged.

| Personal case for member `m` and period `[S, E)` | Treatment |
|---|---|
| Eligible (for an open period: joined at or before `S` and still a member) | Mandatory |
| Joined during the period and still a member | Partial: success counts, an unmet result is neutral (scenario 25) |
| Not a member during the period, or left during it | Not expected (Q5) |

## 5. Check-in qualification and credit

```text
private.grant_credit(group_id, user_id, source, source_id, t) returns boolean:
  v := version with the greatest effective_from ≤ t
  p := check_in_period_at(v, t);  if none → return false                  -- off-schedule
  if v.mode = 'guided' and source <> 'check_in_answer' → return false
  insert into check_in_credits (…) values (…, p.period_date, v.version, p.opens_at, p.closes_at, source, source_id, t)
    on conflict (group_id, user_id, period_date) do nothing
  return found
```

| Event (07 §3) | RPC | Quick mode | Guided mode |
|---|---|---|---|
| Visit or read | none | none | none |
| Direct check-in | `check_in` with no answer | Credit (`check_in`) | Rejected: `answer_required` |
| Check-in answer | `check_in` with an answer | Rejected: `answer_not_accepted` (Q1: quick mode stays textless) | One attributed `check_in_answer` post and a credit |
| Goal activity on a shared goal, an independent campaign, or the caller's own personal goal (including incomplete reports) | `record_goal_activity` | Credit (`goal_activity`) | No credit |
| Post or reply | `create_post` | Credit (`post` or `reply`) | No credit |
| Reaction | `set_reaction` | None | None |
| Celebration | system | None | None |

**`check_in` steps:**
1. Take the locks (§12) and set `t`.
2. Run the committed-retry lookup (TD-01 §6.4).
3. Resolve `v` and `p` at `t`. If no period is open, return `no_open_period`. If `p.period_date` differs from `expected_period_date`, return `period_changed`.
4. **Guided:** require an answer, and require `expected_question` to equal `groups.check_in_prompt` (otherwise `question_changed`, and the client keeps the draft, as `submit_check_in` does today [O]). Insert the answer post; a unique conflict returns `already_answered`. Then grant credit.
5. **Quick:** grant credit. If the member already has credit, return success with `credited: true`.

**Guarantees:**
- The primary key allows exactly one credit per member and period. Later actions are no-ops (scenario 1).
- The partial unique index allows at most one answer post per member and period.
- In guided mode, goal progress never hides an outstanding answer (`answer_required: true`).
- A missing check-in never makes a goal fail.

## 6. Goal activity and evaluation

### 6.1 `record_goal_activity` (follows §12)

1. **Route.** Read the goal's immutable routing columns without a lock: `group_id`, `kind`, `scope`, `owner_user_id`, `source_goal_id`.
2. **Lock** in the canonical order (§12): membership (`for key share`), then the group row (`for share`), then the goal and its active linked campaigns in ascending id order (`for no key update`).
3. **Re-read** the goal state under the lock.
4. **Authorize:**
   - a personal goal accepts only its creator;
   - a linked campaign returns `log_on_source_goal`;
   - an archived goal returns `goal_closed`.
5. **Retry lookup** (TD-01 §6.4).
6. **Time.** Set `t := clock_timestamp()` and `d := local_date_of(t)`. If `d` differs from `expected_local_date` and nothing was committed, return `date_changed`.
7. **Validate:**
   - The `kind` must suit the method: `complete` or `incomplete` for a complete goal; `add` or `incomplete` for an add goal; `update` or `incomplete` for an update goal.
   - Amounts must be valid.
   - A required response is needed for a success record; an incomplete report may include optional context (scenario 9).
   - With `response_mode = 'none'`, the response must be empty.
   - If a response is given, `expected_prompt` must match the current prompt.
8. **Windows.** If none of the goal's windows is open at `t`, return `goal_closed` (§6.2).
9. **Insert** the row with its `dedupe_key` (§6.2). A unique conflict returns `already_completed`.
10. **Credit.** Call `grant_credit(…, 'goal_activity', id, t)`.
11. **Attainment.** Write one-time individual attainment (§6.4) and one-time collective attainment (§7.3).

A single record is evaluated in every window that contains it: individual, collective, and each linked sprint. No second entry and no post is ever created (07 §4; scenarios 11 and 21).

### 6.2 Mixed timelines and completion dedupe

**Counting timeline:** the individual timeline if the goal has one, otherwise the collective timeline.

| Complete goal: individual timeline | Collective timeline | `dedupe_key` | Collective count | Record accepted while |
|---|---|---|---|---|
| recurring | none | `c:<date>` | not applicable | the goal is active |
| one-time | none | `c:once` | not applicable | the individual window is open |
| none | recurring | `c:<date>` | records in the collective period | the goal is active |
| none | one-time | `c:once` | records in the window (one per member; scenario 26) | the window is open and unachieved |
| recurring | recurring, possibly a different rhythm | `c:<date>` | records in the collective period | the goal is active |
| recurring | one-time (scenario 5) | `c:<date>` | member-days in the window | the goal is active; the individual timeline continues after the collective one closes |
| one-time | recurring | `c:once` | each member's single completion, counted in the collective period where it happened | some window is open |
| one-time | one-time | `c:once` | records in the window | some window is open |

- An incomplete report uses `i:<date>`, at most once per day. It is rejected if that day already has a completion.
- Add and Update records have no dedupe key; repeated genuine records are allowed (07 §4).
- **Dedupe makes the collective count simple.** The Complete collective total is the number of non-voided `complete` records in the window. Dedupe already limits these to distinct member-days (recurring) or distinct members (one-time).
- A linked sprint therefore inherits its source goal's counting semantics (07 §4).

### 6.3 Individual evaluation and target resolution

For member `m`, goal `g`, and a window `[o, c)` of the individual timeline, using `m`'s non-voided records:

| Method | Actual | Met |
|---|---|---|
| Complete, recurring | Number of `complete` records (distinct dates) | actual ≥ target |
| Complete, one-time | 1 if a `complete` record exists | an attainment row exists (§6.4) |
| Add, recurring | Sum of `add` amounts | actual ≥ target; the full total is kept |
| Add, one-time | Sum since activation | an attainment row exists |
| Update, recurring | The latest `update` in the window, ordered by `(occurred_at, id)` | increase: actual ≥ target; decrease: actual ≤ target; no observation means unreported |
| Update, one-time | The latest value overall | an attainment row exists (first attainment, 07 §4) |

**Reporting state** (07 §3: never infer failure):
- `met` when the target is met;
- otherwise `in_progress` when progress records exist;
- otherwise `reported_incomplete` when only incomplete reports exist;
- otherwise `unreported`.

A closed window that was not met is labelled `not_met`, and keeps that reporting detail.

**Target resolution:**

| Timeline | Target used |
|---|---|
| Recurring individual | At `o* = max(o, goal.activated_at)`: the latest `goal_member_targets` entry when the goal is personalized, otherwise the latest `individual` series version |
| Recurring collective | The latest `collective` series version at `o*` |
| One-time (either timeline) | The version in effect at the evaluation instant `min(now, close)` |

The threshold comes from the individual version selected the same way.

### 6.4 One-time individual attainment (stored)

A row in `goal_member_achievements (goal, m)` is written, under the goal lock, the first time the condition holds:
- **During `record_goal_activity`:** after the insert, the condition is evaluated with the target in effect at `t`, and `activity_id` is set.
- **During a one-time target change** (`save_goal` or `set_my_goal_target`): for each participant who has not yet attained it, the condition is evaluated against the new target at the change instant, and `activity_id` is null.

Once written, attainment is permanent. Raising the target later does not undo it; lowering the target can attain it immediately. A member who has attained the goal can still record Add or Update values: they are kept, and they still count toward any open collective window. A repeated Complete is blocked by `c:once`.

### 6.5 Measurement progress (Update goals)

- The baseline `b` is the member's first non-voided `update` record.
- If there is no baseline, no percentage is shown.
- If the baseline already meets the target, the state is "achieved" and no percentage is calculated.
- Otherwise the percentage is `(v - b) / (T - b)`, clamped to 0–1 for display only. Actual values are always returned.

Scenario 7: entries of $450 and then $600 show $600, not a sum, and the history keeps both.

## 7. Collective targets and campaigns

### 7.1 Collective totals

The source `src` is `g.source_goal_id` for a linked campaign and `g` otherwise. Totals count non-voided records from all users, including former members (07 §5):

| Method of `src` | Total over the window |
|---|---|
| Add | Sum of `add` amounts |
| Complete | Number of `complete` records (§6.2) |

Contributions beyond an individual target still count (07 §4–§5). Totals are kept beyond 100%.

### 7.2 Windows

- **Linked sprint.** The window opens at `campaign.activated_at`. Pre-launch activity is excluded (scenario 11).
- **One-time.** A row counts when it occurs before `local_day_start(deadline_date + 1)` and, if the target is achieved, no later than `achieved_at`. Once achieved, the window closes ("active until accomplished", 07 §4).

### 7.3 Attainment and celebration (exactly once)

Attainment is checked by every write that could reach a one-time collective target. Each such write already holds that goal row `for no key update` (§12):

| Writer | Candidates |
|---|---|
| `record_goal_activity` on `g` | `g` if it has a one-time collective timeline, plus the active linked campaigns of `g` |
| `save_goal` changing a one-time collective target | That goal |
| `void_goal_activity` | None. It is blocked whenever it could affect an achieved target (TD-01 §7.3), and an unachieved total can only shrink. |

```text
for c in candidates (already locked):
  if c.achieved_at is null and collective_total(c, t) ≥ collective_target(c, t):
     update goals set achieved_at = t where id = c.id
     insert community_posts (kind 'celebration', goal_id = c.id, …) on conflict do nothing
```

- **Exactly one achievement.** Every writer that could change a candidate's total or target holds its lock, so exactly one transaction observes the crossing.
- **Backstop.** A unique index on `community_posts (goal_id)` for celebrations is the final guard.
- **Missed deadline.** A deadline that passes unmet closes the target with no post.
- **Recurring collective periods** never auto-post (Q2).

## 8. Streaks

### 8.1 Outcome per period

| Streak (07 §5) | Success | Pending: open, not yet met | Neutral | Fail: closed, not met |
|---|---|---|---|---|
| Personal check-in | Credit exists | No credit yet | A partial version period, a partial membership period, or the member was not expected | A mandatory period without credit |
| Group check-in | Credited eligible members ≥ required(E, T) | Not yet | `#E = 0` (no division); a partial version period not met | Otherwise |
| Personal goal | Individual result is `met` | Not yet | A partial goal period or partial membership period; a period truncated by archiving and not met | Otherwise. One-time goals have no streak. |
| Group goal, individual or both | Eligible members meeting their target ≥ required(E, T) | Not yet | `#E = 0`; a partial or truncated period not met | Otherwise |
| Group goal, collective-only and recurring | Collective total ≥ collective target | Not yet | A partial or truncated period not met | Otherwise. Not membership-based, so `#E = 0` does not make it neutral. |

- `T` comes from the version in effect at the period's start.
- A both-goal's group streak uses the individual rule only (scenario 24).
- A success during an open period is returned with `provisional: true`, because it can still revert before close (07 §5).
- **Truncated period.** Archiving a goal at `archived_at` truncates its open period. That period scores success if already met and is neutral otherwise. Later periods are not evaluated.

### 8.2 Current and longest streak

```sql
with o as (select period_date, outcome from <outcomes>),
     runs as (select *, count(*) filter (where outcome = 'fail') over (order by period_date) as run_id from o)
select
  (select count(*) from runs where outcome = 'success' and run_id = (select max(run_id) from runs)) as current_streak,
  (select max(n) from (select count(*) filter (where outcome = 'success') as n from runs group by run_id) x) as longest_streak;
```

Neutral and pending periods neither extend nor break a run. Only a closed fail starts a new run (07 §5).

### 8.3 Worked example: scenario 3

Four eligible members; four checked in and three read.

| Streak | Threshold | Required | Actual | Outcome |
|---|---|---|---|---|
| Check-in | 100% | 4 | 4 | Success (provisional) |
| Reading | 100% | 4 | 3 | Pending; no reset before close |
| Reading | 75% | 3 | 3 | Success |

### 8.4 Closed-period stability

**Invariant.** Through the RPCs, no inputs to a period whose window has closed (`closes_at ≤ now`) ever change. Its outcome, and therefore every longest streak, is fixed. The table lists every permitted mutation:

| Mutation | Effect on closed periods |
|---|---|
| `record_goal_activity`, `check_in`, `create_post` | Stamped `now`; credited only to the open period |
| `void_goal_activity` | Allowed only while every window containing the record is open and unachieved (TD-01 §7.3) |
| Join or leave (span triggers) | `joined_at = now`; `left_at = now` is set only on open spans |
| Check-in config change (H7) | New version starts at a future boundary. A pending version may be replaced only before it starts. |
| Recurring target or threshold change | Starts when the timeline's open period closes |
| One-time target change | Only while the window is open and unachieved; otherwise `target_locked` |
| A member's first personalized target | Starts at the open period's `opens_at`; affects the open period only |
| Goal definition edit | Only in the draft window, when no period has closed (TD-01 §7.1) |
| Archive goal or campaign | Truncates the open period (§8.1); closed periods untouched |
| Attainment rows, `achieved_at` | Written once, at `t`, while the window is open |
| Response mode, question wording, widgets, order, feature, identity, `personal_goals_allowed`, pins, reactions, profile names | Presentation only, or snapshotted where it matters |
| Legacy RPCs | Write only legacy tables, which the engine never reads |

**Administrative exceptions** sit outside the RPCs. None of them is reachable from the app [O: no deletion UI]:

| Exception | Effect | Control |
|---|---|---|
| Deleting an account | Cascades that user's spans, activity, credits, posts, and attainment, which changes past aggregates | Dashboard only; needs approval |
| Deleting a group | Removes everything for the group | Dashboard only |
| Hosted reset (TD-01 §10.3) | Removes all data | Needs explicit approval |
| Manual SQL or corrective migrations | Arbitrary | Reviewed migrations only |
| A PostgreSQL tzdata update that changes historical rules | Past windows could shift (very rare; rule changes are almost always for future dates) | Accepted risk; noted |
| A server clock fault | Wrong stamps | Accepted risk |

`redesign_history_invariants.sql` runs every row of the first table against snapshots of closed outcomes (§14).

## 9. Aggregates

| Metric | Definition |
|---|---|
| Current participation | For the open check-in period: `#E`, the credited members of `E`, and a per-member list of `{display_name, is_you, credited}` in `list_group_members` order [O]. Newcomers appear as not yet expected. |
| Cumulative check-ins (personal or group) | Count of credits in `[from_date, to_date]`, labelled "check-ins", never "days". The default window is all time; the choice belongs to TD-04. |
| Cumulative accomplishments | Complete: number of completion records (personal) or member-days (group). Add: sum of amounts. |
| Combined individual attainment | The sum over `m` in `E` of `min(actual, target)`, divided by the sum over `m` in `E` of `target`. Reported with the total over **all** contributors and with members meeting the target out of `#E`. |
| Members meeting targets | Number of `m` in `E` whose result is `met`, with names; works for Update goals. Values are never summed or averaged. |
| Collective milestone | Collective total ÷ target; the total is kept beyond 100% |
| Contribution breakdown | One row per current member; former members combined into one unnamed row (Q7) |

For a one-time individual timeline, `E` is the current membership while the window is open, and the membership at the closing instant (deadline or archiving) afterwards.

**Personal goals** feed only metrics about their creator. They never feed collective totals, combined attainment, members meeting targets, breakdowns, or group goal streaks. Their activity still earns credit (§5).

Worked examples:
- **Scenario 4.** Actuals of 8, 2, and 3 against a target of 4 give a total of 13, combined attainment of (4+2+3)/12 = 75%, and 1 of 3 members meeting the target.
- **Scenario 14.** The total is 17, and attainment over the 4 eligible members is 4 of 4.

## 10. Expectation changes (H7 approved)

### 10.1 Initial activation

See §3.1. Check-in version 1 and a new goal each start at the current time, in a partial period that cannot penalize anyone.

### 10.2 Check-in schedule, mode, or threshold change at instant `t`

```text
c := closes_at of the old version's period open at t, else t      -- an unselected weekday has no open period
e := the earliest instant ≥ c that is a boundary of the NEW schedule
     (daily or weekdays: any local midnight; weekly: Monday local midnight)
insert or replace the pending version: effective_from = e, activated_at = e
```

The old schedule keeps producing periods until `e`.

- **Daily → weekly on a Wednesday.** Daily periods continue Thursday–Sunday; weekly starts Monday.
- **Weekly → daily.** The current week stays expected; daily starts the following Monday.
- **Pending changes.** Saving again before `e` replaces the pending version; reverting to the current settings deletes it.
- **Return value.** `effective_from` is returned so the editor can explain when the change starts.

### 10.3 Other changes

| Change | Effective |
|---|---|
| Guided question wording | Immediately. Answers keep a snapshot, and stale forms get `question_changed` [O]. |
| Recurring individual target or group threshold | New version in the individual series at the close of the open individual period |
| Recurring collective target | New version in the collective series at the close of the open collective period, independent of the individual series |
| One-time target (either timeline) | Immediately while open and unachieved, then the attainment check (§6.4, §7.3). Otherwise `target_locked`. |
| A member's first personalized target | Current open period (one-time: immediately unless already attained) |
| A member's later personalized target | Next period (one-time: immediately unless already attained) |
| Draft-window goal edit | In place, with no versioning (TD-01 §7.1) |
| Response mode | Records made afterwards |
| Widgets | Immediately; presentation only |
| Join or leave | §4 |
| Goal created mid-period | Logging allowed immediately; the first period is partial (scenario 17) |

## 11. Read models

`get_group_page(group_id)` returns one JSON document, computing values only for **selected** widgets. Abridged:

```json
{
  "server_now": "2026-12-03T18:04:00Z", "time_zone": "America/Chicago", "today": "2026-12-03",
  "group": { "id": "…", "name": "Seek First", "description": "", "icon_key": "sprout",
             "banner_key": "default", "banner_focus_y": 50, "member_count": 4 },
  "viewer": { "role": "member", "can_manage": false, "can_create_personal_goal": false },
  "check_in": {
    "schedule": "daily", "weekday_mask": null, "mode": "guided", "question": "…",
    "period": { "date": "2026-12-03", "opens_at": "…", "closes_at": "…", "partial": false }, "next_opens_at": null,
    "me": { "credited": false, "answer_required": true, "answered": false },
    "pending_change": null,
    "widgets": {
      "participation_current": { "eligible": 4, "credited": 3, "members": [ { "display_name": "…", "is_you": true, "credited": false } ] },
      "checkin_streak_group":  { "current": 6, "longest": 11, "today": { "outcome": "pending", "required": 4, "actual": 3 } }
    }
  },
  "goals": [ {
    "id": "…", "kind": "goal", "scope": "shared", "name": "Read", "method": "complete", "rhythm": "daily",
    "participation": "individual", "unit": null, "response": { "mode": "optional", "prompt": "…" },
    "featured": false, "can_participate": true,
    "me": { "period": { "date": "2026-12-03", "closes_at": "…" }, "target": 1, "actual": 0,
            "state": "unreported", "partial": false },
    "collective": null,
    "widgets": { "goal_streak_group": { "current": 3, "longest": 9, "threshold": 75,
                 "today": { "outcome": "success", "provisional": true, "required": 3, "actual": 3 } } }
  } ],
  "personal_goals": [ {
    "id": "…", "kind": "goal", "scope": "personal", "name": "Run", "method": "add", "rhythm": "weekly",
    "unit": "miles", "response": { "mode": "none", "prompt": null },
    "creator": { "display_name": "Sam", "is_you": false }, "can_participate": false,
    "me": { "period": { "date": "2026-11-30", "closes_at": "…" }, "target": 10, "actual": 6,
            "state": "in_progress", "partial": false },
    "widgets": { "goal_streak_personal": { "current": 2, "longest": 4 } }
  } ],
  "pin": null,
  "revisions": { "config_revision": 7 }
}
```

**Goal items as implemented** also carry `collective_rhythm`, `personalized`, `direction`, `deadline_date`, `activated_at`, `archived_at`, `revision`, `source`, `can_manage`, and `definition` (managers only, with `draft` and `pending_targets`). `me` is null for a linked campaign; otherwise it has `completed`, `reported_incomplete_today`, and `records`, plus period progress when there is an individual timeline (`met`, `state`, `report`, `baseline`, `ratio`, `pending_target`, `can_set_target`). `collective` has `period`, `partial`, `target`, `total`, `ratio`, `state`, `achieved_at`, `pending_target`, and `my_contribution`. A celebration feed item carries `celebration: {goal_id, name, kind, method, unit, target, total}`.

**Personal goals** use the same item shape and widget functions as shared goals:
- `personal_goals` lists every current member's active personal goals, with the viewer's own goals first and the rest in `list_group_members` order.
- For a personal goal, `me` describes the **creator's** progress.
- The client renders controls only when `can_participate` is true. The server enforces this separately.
- Group fields are absent.
- How these goals are composed and navigated belongs to TD-04.

**Other reads:**
- Previews render this same shape from labeled sample data and never call write RPCs (07 §6).
- Every value is computed on read from stored facts. At demo scale this is small. Closed outcomes are stable (§8.4), so a cache could be added later without changing any result; none is proposed.

**Testable time.** Each public RPC is a thin wrapper over a `private.*_at(…, at_time default null)` function. That function takes `coalesce(at_time, clock_timestamp())` after acquiring its locks. Tests call the private function with fixed instants. This extends the existing `weekly_check_in_view(…, at_time)` [O].

## 12. Locking and concurrency

### 12.1 Canonical lock order (every RPC, including the existing ones)

| Level | Row | Modes used |
|---|---|---|
| L1 | `group_invites` row (join only) [O] | `for update` |
| L2 | The caller's own `group_members` row | `for key share` (participation [O]); `for share` (owner checks [O]); `for update` (`leave_group` [O]) |
| L3 | The `groups` row | `for share` (participation, pins); `for no key update` (configuration writes, as in `rename_group` and `set_weekly_check_in_schedule` [O]) |
| L4 | `goals` rows, in ascending id order | `for no key update` |

**Rules:**
1. Acquire locks in level order: never L3 after L4, or L2 after L3.
2. Before L2, read only **immutable** routing columns:
   - `goals`: `group_id`, `kind`, `scope`, `owner_user_id`, `source_goal_id`;
   - `community_posts`: `group_id`.
3. The L4 set is fixed while the L3 lock is held. Creating or archiving a campaign needs L3 `for no key update`, which conflicts with `for share`, so the set of active linked campaigns cannot change between reading it and locking it.
4. L4 always uses `for no key update`, never `for share` followed by an upgrade. This removes the share-then-upgrade deadlock in revision 1's §6.1.
5. Take `clock_timestamp()` only after the last lock.
6. Implicit foreign-key locks (`for key share` on `groups`, `goals`, versions, and `auth.users` when inserting children) are compatible with every mode above. Credits reference only versions that are already in effect; pending versions are never referenced, and only pending versions are ever deleted.

| RPC | L1 | L2 | L3 | L4 |
|---|---|---|---|---|
| `join_group_by_invite` [O] | update | insert | foreign-key key share | none |
| `leave_group` [O] (span trigger) | none | update | none | none |
| `create_group_with_config` | none | insert (new rows) | insert | insert |
| `update_group_settings` | none | share | no key update | none |
| `save_goal`, `archive_goal`, `arrange_goals` | none | share (owner) or key share (creator) | no key update | Affected goal(s), plus the source or its campaigns, in id order |
| `set_my_goal_target` | none | key share | share | the goal |
| `record_goal_activity`, `void_goal_activity` | none | key share | share | the goal plus its active linked campaigns, in id order |
| `check_in`, `create_post` | none | key share | share | none |
| `set_reaction` | none | key share | none | none |
| `pin_post`, `unpin_post` | none | share | share | none |
| Legacy write RPCs [O] | none | key share or share | share or no key update | none |
| Reads | none | none | none | none (snapshot reads) |

**Why this cannot deadlock.**
- Every transaction acquires locks in the same level order, and within L4 in ascending id order.
- A configuration writer (L3 `for no key update`) and a participation writer (L3 `for share`) conflict at L3, before either reaches L4.
- Two participation writers on the same goal share L3 and then queue on the same first L4 row.

### 12.2 Races and guarantees (each one tested; §14)

| Race | Guarantee |
|---|---|
| Two check-ins by one member in one period, with different ids | The credit primary key keeps one; the second returns `credited: true` |
| `check_in` and `record_goal_activity` at the same time | One credit; the first committer's source wins |
| Two completions on the same day | The dedupe index keeps one; the second gets `already_completed` |
| Two members' contributions crossing a sprint target | The sprint row lock (L4) serializes them: one `achieved_at`, one celebration |
| A contribution and a one-time target change | Serialized at L3; the attainment check runs in whichever commits second |
| Creating a sprint and a source contribution | Serialized at L3; the contribution is either before `activated_at` and excluded, or after it and counted |
| Archiving a source and its sprint, from two transactions | Serialized at L3 |
| Leaving during an activity write | L2 `for key share` versus `for update` [O]: the activity either commits first and is kept, or comes after and gets `42501` |
| Configuration save during a check-in | Serialized at L3; new versions are future-dated anyway |
| Two pins on the same day | The `(group_id, local_date)` primary key |
| Retry after a lost response | The idempotency contract (TD-01 §6.4) |

Every multi-effect write (activity with credit, attainment, and celebration; or an answer with its post and credit) happens in one transaction.

## 13. Validation limits

| Field | Rule |
|---|---|
| Group and goal names | `trim_name`, 1–80 [O] |
| Description | At most 500 characters |
| Guided question, goal prompt | 1–300 [O] |
| Unit | 1–40 |
| Check-in answer, goal response | 1–1000 [O] |
| Post or reply body | 1–2000 |
| Any number | Absolute value below 1e12, at most 4 decimals, finite |
| Add amount; Add target; collective amount | Greater than 0 |
| Complete target | Integer: daily and one-time are 1; weekly 1–7; every 30 days 1–30; collective count 1–1,000,000 |
| Update target | Any finite value |
| Threshold | Integer 1–100, default 100 |
| `weekday_mask` | 1–127 |
| Deadline | On or after the activation date |

`private.validate_group_config` and `private.validate_goal_definition` report every error with its path. The editor uses `validate_group_config`; the server remains authoritative (08 §5).

## 14. Test plan

### 14.1 Suites

All suites are PGlite unless marked E1. Fixtures are synthetic rows with explicit timestamps; assertions call the `private.*_at` functions.

All suites below exist. Goal assertions for streaks are in `redesign_goal_streaks.sql`; for transitions, corrections, and retries in `redesign_goal_changes.sql`; and for closed-period stability in `redesign_goal_history.sql`.

| Suite | Asserts |
|---|---|
| `redesign_period_engine.sql` | Partition invariants for `America/Chicago` across 2026-03-08 and 2026-11-01; a zone whose DST change happens at midnight (e.g. `America/Asuncion` — [Unknown] whether PGlite's tzdata includes it; the test asserts invariants and fails loudly if the zone is missing); weeks, weekdays, the 30-day example, deadlines, pins; equality with `weekly_check_in_window` |
| `redesign_check_in_credit.sql` | Every row of the §5 table, in both modes; off-schedule activity; one credit; one answer; stale question; quick mode rejecting an answer |
| `redesign_goal_evaluation.sql` | Every method and timeline in 07 §4; reporting states; required responses; baseline edge cases; per-timeline target resolution |
| `redesign_campaigns.sql` | Totals; linked window; pre-launch exclusion; exactly-once celebration; deadlines |
| `redesign_streaks.sql` | Every cell of §8.1; current and longest |
| `redesign_aggregates.sql` | §9, including scenarios 4 and 14 |
| `redesign_transitions.sql` | §10 |
| `redesign_idempotency.sql` | The TD-01 §6.4 contract |
| `redesign_history_invariants.sql` | Every row of the first table in §8.4 |
| `run-concurrency.mjs` additions (E1) | §12.2, using the existing blocking-wait helpers [O]. Each pair runs in both orders and asserts no deadlock (`40P01`). |

### 14.2 Regression and concurrency cases by review issue

| Review issue | Cases |
|---|---|
| 1. Independent target versioning | (a) A weekly individual target changed on a Wednesday while the collective 30-day target is unchanged until its cycle ends. (b) A collective change mid-cycle does not change the individual target for this week. (c) A one-time collective change applies immediately; an individual daily change applies tomorrow. (d) Each series resolves at its own `o*`. |
| 2. Lock order | (a) Every pair in §12.2 in both orders on E1, with no `40P01`. (b) Sprint creation versus a source contribution gives exact pre-launch exclusion. (c) A one-time target lowering versus a contribution gives one celebration. (d) Leave versus record. |
| 3. Idempotency | (a) A committed retry returns the original plus current state. (b) A reused id with a changed payload gives `request_reused`. (c) A quick check-in no-op retried in the same period succeeds and stores nothing. (d) The same request after the boundary gives `period_changed`. (e) `record_goal_activity` committed at 23:59:59 and retried at 00:00:05 returns the original; uncommitted, it gives `date_changed`. (f) `update_group_settings` retried after commit with a stale revision succeeds. (g) A former member's retry gets `42501`. |
| 4. Activation versus boundary | (a) Daily cutover at 15:00 with zero credits gives neutral, not fail. (b) Weekly cutover on a Thursday gives a partial week. (c) A group created mid-day gives a partial day. (d) An owner change gives a non-partial first period. (e) No credit can be stamped before `activated_at`. |
| 5. Mixed timelines and attainment | (a) Every row of the §6.2 table. (b) Lowering a one-time target gives immediate attainment and one celebration. (c) Raising it after attainment keeps it attained. (d) A change after the deadline gives `target_locked`. (e) Concurrent attainment: one `achieved_at`. |
| 6. Closed-period stability | `redesign_history_invariants.sql`: snapshot closed outcomes and longest streaks, apply every permitted mutation, re-evaluate, and compare. Also: archive truncation; a void blocked after close or attainment. |
| 7. Cutover and legacy | Upgrade fixture: mapping; partial cutover period; legacy RPCs still work; a legacy post after cutover creates no credit and appears in the feed; all 13 existing suites still pass. |

## 15. Traceability: 07 §8 acceptance scenarios

"Status" is the status of the backend design. The UI owner records manual verification in TD-06.

| # | Scenario | Backend mechanism | Test | UI or manual | Status |
|---|---|---|---|---|---|
| 1 | Focus Accountability: daily quick check-in, no goals | Daily quick check-in; a reply credits once; reactions give nothing; no goals | `check_in_credit` | TD-04 | Designed |
| 2 | 1% Better: guided daily | Only the answer credits; one post | `check_in_credit` | TD-03, TD-04 | Designed |
| 3 | Seek First: thresholds | §8.1, §8.3 | `streaks` | TD-04 | Designed |
| 4 | Iron Pumpers: 8, 2, 3 | §9 | `aggregates` | TD-04 | Designed |
| 5 | Reading campaign: daily Complete plus a collective 100 by deadline | Mixed timelines (§6.2, recurring with one-time); §7.3 | `campaigns` | TD-04, TD-05 | Designed |
| 6 | Personal Growth | Creator-only control; visible to all current members; credits check-ins; no group aggregates | TD-01 `personal_goals_access`, `check_in_credit` | TD-03, TD-04 | Designed |
| 7 | Savings: $450 then $600 | Latest value; history kept; one-time attainment | `goal_evaluation` | TD-04 | Designed |
| 8 | Study group: weekdays plus weekly Add | Weekday mask; off-day activity kept without credit | `check_in_credit`, `goal_evaluation` | TD-04 | Designed |
| 9 | Diet: required response | Success requires a response; an incomplete report earns credit; streaks diverge | `goal_evaluation`, `streaks` | TD-03, TD-04 | Designed |
| 10 | Neighborhood cleanup | Collective-only one-time Add; celebration | `campaigns` | TD-04 | Designed |
| 11 | Running sprint | Linked window over source activity; `log_on_source_goal`; one celebration | `campaigns`, concurrency | TD-04 | Designed |
| 12 | Bird challenge | Separate goal; response stays on the record | `campaigns` | TD-04, TD-05 | Designed |
| 13 | 30-day Complete from Jan 15 | §2; `c:<date>` dedupe | `period_engine`, `goal_evaluation` | TD-04 | Designed |
| 14 | Member joins Friday | §4; §9 | `aggregates` | none | Designed |
| 15 | Member departs midperiod | Span `left_at`; contributions kept | `history_invariants` | none | Designed |
| 16 | Chicago group, member elsewhere, DST | Server-side group zone | `period_engine` | TD-04 | Designed |
| 17 | Weekly goal created Thursday | Partial first period | `streaks`, `transitions` | none | Designed |
| 18 | Minimal or maximal widgets | Presentation only | TD-01 widget checks | **TD-04** | Backend designed; UI pending |
| 19 | Default new group | Defaults; zone capture; a partial first day | TD-01 config suite | TD-03 | Designed |
| 20 | Final widget defaults | `default_goal_widgets`; an empty selection is allowed | TD-01 widget checks | TD-03, TD-04 | Designed |
| 21 | Guided answer versus goal response | One answer post; the goal response stays on the record; replies are threaded | `check_in_credit`, TD-01 community | TD-05 | Designed |
| 22 | Daily pin and date deadline | §2 expiry and exclusive deadline | `period_engine` | TD-05 | Designed |
| 23 | No eligible members | `#E = 0` is neutral | `streaks` | none | Designed |
| 24 | Both individual and collective | Individual rule; collective-only uses the collective rule | `streaks` | TD-04 | Designed |
| 25 | Newcomer misses a partial period | Partial period is neutral | `streaks` | none | Designed |
| 26 | Independent one-time Complete | `c:once`; one record per member | `goal_evaluation`, `campaigns` | none | Designed |
| 27 | Feature, then clear | `arrange_goals` and the `featured` flag | TD-01 config suite | **TD-04** | Backend designed; UI pending |

## 16. Open items

- **Unknown:** whether a hosted reset removes Auth users.
- **Resolved:** PGlite's time zone data includes `America/Asuncion`; the period suite checks it.
- **Increment 1 suites:** `redesign_period_engine`, `redesign_check_in_credit`, `redesign_streaks` (including check-in widgets), `redesign_transitions`, `redesign_idempotency`, `redesign_history_invariants`, the TD-01 §11 access suites, `upgrade/redesign_*`, and `concurrency-redesign.mjs`, which adds a randomized multi-connection run because the paired blocking races alone cannot form a deadlock cycle.

- **Increment 2 suites:** `redesign_goal_evaluation`, `redesign_campaigns`, `redesign_aggregates`, `redesign_goal_streaks`, `redesign_goal_changes`, `redesign_goal_history`, `redesign_goal_authority`, `redesign_personal_goals_access`, `upgrade/goals_*`, and the goal races and goal operations in `concurrency-redesign.mjs`.

No other product questions remain for the backend.
