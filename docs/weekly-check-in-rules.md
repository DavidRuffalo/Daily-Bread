# Weekly Check-in Rules

**DB-05 proposal for David and Chris to review.** A group owner can turn on
one optional weekly check-in. The existing ad hoc form remains available
and weekly and ad hoc answers both appear in group history. Owners and
members use the same status choices and short update as the
[current check-in](check-in-prompts.md).

## Schedule

- The owner selects a named IANA time zone such as `America/Chicago` or
  `UTC`. The UI can suggest the browser's zone and shows the saved group zone
  to everyone. PostgreSQL resolves all boundaries using the saved zone.
- Each week opens Monday at 12:00 a.m. local time and closes at the next
  Monday at 12:00 a.m. A new submission is eligible at the opening instant
  and up to, excluding, the closing instant. Use the server clock for
  eligibility.
- Convert each local Monday boundary to UTC independently. Use PostgreSQL's
  named-zone conversion for skipped or repeated local times. In Chicago the
  week starting March 2, 2026, runs from `2026-03-02T06:00:00Z` to
  `2026-03-09T05:00:00Z` (167 hours). The October 26, 2026, week runs from
  `2026-10-26T05:00:00Z` to `2026-11-02T06:00:00Z` (169 hours).
  [PostgreSQL time zones](https://www.postgresql.org/docs/current/functions-datetime.html#FUNCTIONS-DATETIME-ZONECONVERT)
- Enabling or resuming starts on the first local Monday boundary strictly
  after the save. Show the first opening date before a member can post.
  Existing groups start with weekly check-ins off.
- Pausing an open week lets that week finish and stops the next opening.
  Pausing a scheduled start cancels it immediately. Owners can change the
  time zone while paused and then resume using the new zone. The schedule
  response includes the next opening or any pending pause time.

## Answers and history

- Each current member, including the owner, can submit one weekly answer
  per group and period. The database enforces uniqueness on the group,
  member, and UTC opening instant. A member who joins midweek can answer
  for the remainder of that period. Ad hoc answers have their own posting
  flow and leave weekly completion available.
- The weekly form uses the group's current question. The server compares
  it with the question the form displayed and saves the question alongside
  every answer. A midweek edit applies to new answers and leaves earlier
  answers in that week with the question they answered.
- Store each weekly answer's opening time, closing time, and group time zone
  with the answer or its period record. History displays these saved values
  and the saved question. It uses current group membership for access, just
  like the existing check-in list.
- Personal progress counts accepted weekly answers by the current member
  in that group, including an answer for the open week as soon as it is
  saved. It shows up to four recent completed weeks in each answer's saved
  time zone.
- As in the existing posting flow, the client keeps a request UUID for an
  unchanged retry. The server verifies current membership before replaying
  a committed answer. An exact retry returns that answer even after the
  period closes or the question changes. A reused UUID with different
  inputs fails without exposing the existing row.
- Serialize eligibility and question checks with schedule and prompt edits.
  Check the server time after acquiring the relevant lock. Simultaneous
  submissions with different IDs can create at most one weekly answer.
  Existing four- and five-argument ad hoc calls continue to work.

## RPC contract

These names and fields give the UI and database tasks a shared starting
point. Times are ISO 8601 UTC timestamps.

| RPC | Inputs | Result and access |
| --- | --- | --- |
| `get_weekly_check_in` | `target_group_id` | The caller's current weekly view below. Current group members can read it. |
| `set_weekly_check_in_schedule` | `target_group_id`, `action`, `expected_revision`, `time_zone` for `enable` and `change_time_zone` | Returns the updated weekly view. The owner can `enable`, `pause`, `resume`, or `change_time_zone`. Use a null revision for the initial enable. Compare the supplied revision before changing settings. |
| `submit_weekly_check_in` | `target_group_id`, `check_in_id`, `expected_opens_at`, `expected_prompt`, `check_in_status`, `check_in_note` | Returns the saved check-in with its weekly period. Current group members can submit within the current period. Reuse the existing status and note validation. |

`enable` applies to an unscheduled group. `pause` applies to a scheduled
opening or an open week without a pending pause. `resume` and
`change_time_zone` apply once the schedule is paused. The server checks the
schedule state at save time and returns the effective dates in the response.

The weekly view includes these fields.

| Field | Meaning |
| --- | --- |
| `can_manage` | Whether the signed-in member is the owner. |
| `state` | `unscheduled`, `scheduled`, `paused`, `open`, or `submitted`. The last two states describe the current week for this caller. |
| `time_zone`, `revision` | Saved schedule settings. Both are null when unscheduled. The revision changes when settings change. |
| `next_opens_at`, `pauses_at` | The next opening if one is scheduled and the pending pause time if the owner has requested one. Otherwise the relevant field is null. |
| `period` | `{ opens_at, closes_at, time_zone }` when the current period is open, including a week the caller has already answered. Otherwise null. |
| `prompt` | Current group question to display. |
| `my_check_in_id` | The caller's saved check-in ID in the current period, or null. |

A saved weekly answer includes the ordinary check-in fields and a
`weekly_period` with the same shape as `period`. The group history view
can show a week label for those rows. Ad hoc rows have a null
`weekly_period`.

### Errors the UI can handle

Weekly conflicts use SQLSTATE `PT409` with a stable reason in the error
`details` field. The UI uses that reason to decide what to show.
[PostgREST errors](https://docs.postgrest.org/en/stable/references/errors.html#raise-errors-with-http-status-codes)

| Error or reason | When it applies | UI behavior |
| --- | --- | --- |
| `42501` | Caller lacks the required group membership or owner role. | Show sign-in or access feedback. |
| `22023` | A field is invalid, such as the zone, status, or update. | Keep the draft and show the field to correct. |
| `weekly_period_closed` | The expected period is no longer the current open period, or the schedule is paused. | Show that the old form is closed. Keep the answer draft and require review before posting in a new week. |
| `weekly_prompt_changed` | The period is current and the displayed question has changed. | Refresh the question and keep the draft for review. |
| `weekly_already_submitted` | A different request already saved a weekly answer for this member and period. | Refresh to show the saved answer and Submitted state. |
| `weekly_request_conflict` | The request UUID was already used with different inputs. | Refresh and ask the member to review before trying again. |
| `weekly_schedule_changed` | The schedule revision is stale or the action is unavailable in the current state. | Refresh the schedule and keep the attempted settings visible. |

If a response is lost, the form keeps its request UUID and original
period and question for an unchanged retry. A response that definitively
rejects the old period or question makes the member review before
starting a new request.

## Acceptance checks

- A group with weekly check-ins off can still post ad hoc answers. Upgrading
  preserves older rows and the current posting API.
- The first week opens at the saved local Monday. Posting succeeds exactly
  at opening and a new request for that period fails at closing. Spring
  and fall daylight-saving weeks match the UTC examples above.
- Switching a user's browser time zone gives the same period and deadline.
  An owner can pause after an active week or cancel a pending start. Changing
  zones while paused leaves past dates and answers intact. A stale owner
  save refreshes the schedule and preserves the attempted settings.
- Two group members can each answer once. An exact retry returns the same
  row across a deadline or prompt change. Two different requests from the
  same member create one row. A former member cannot replay it.
- The browser preserves the draft for a changed question or closed week.
  The history shows the saved week and question. The owner and members see
  only information their roles and group membership allow.

Before implementation, David and Chris should review the fixed Monday
window, pause timing, and use of the current group question during a week.
After approval, DB-13 can implement settings once DB-07 is complete,
and DB-14 can sketch the owner and member flows using the contract above.
[Parallel backlog](parallel-backlog.md)
