# Daily Bread Parallel Backlog

Last verified December 2, 2026. Use this page for priorities and the linked
GitHub issues for claims and progress. David and Chris can each work directly
or with their AI. The suggested lead is the first person to offer the task to.
Either can claim available work.

## Release and open reviews

The final submission shipped at `89e2904`. Pages is serving the redesign,
group management, and weekly check-ins. The signed-in owner/member walkthrough
is tracked separately. [Release PR #49](https://github.com/DavidRuffalo/Daily-Bread/pull/49) · [Pages deployment](https://github.com/DavidRuffalo/Daily-Bread/actions/runs/46995931681) · [Published app](https://davidruffalo.github.io/Daily-Bread/)

| Review order | What to review | State |
| --- | --- | --- |
| 1 | Older check-ins, stable pagination, and retry | Awaiting Chris's review. [PR #50](https://github.com/DavidRuffalo/Daily-Bread/pull/50) |
| 2 | Weekly progress, history filters, sticky shortcuts and the caption fix, dashboard search and pins | Draft builds on #50. Review the combined app on phone and desktop. [PR #51](https://github.com/DavidRuffalo/Daily-Bread/pull/51) |
| 3 | Owner member removal, confirmation, and retained check-in history | Draft builds on #51. Hosted rollout depends on DB-23 and approval of the new migration. [PR #52](https://github.com/DavidRuffalo/Daily-Bread/pull/52) · [Issue #53](https://github.com/DavidRuffalo/Daily-Bread/issues/53) |

The December 2 read-only database check found five recorded migrations,
the weekly history view, and no owner-removal function. Follow the
reconciliation issue before the next hosted migration. [Issue #53](https://github.com/DavidRuffalo/Daily-Bread/issues/53)

## What to pick up now

| Assigned to | Release work | Build work |
| --- | --- | --- |
| David | Reconcile the hosted migration history and rehearse the removal upgrade. [Issue #53](https://github.com/DavidRuffalo/Daily-Bread/issues/53) | Measure the initial dashboard and sign-in download and reduce it. [Issue #55](https://github.com/DavidRuffalo/Daily-Bread/issues/55) |
| Chris | Review #50 first. Run the signed-in Pages pass with existing owner and member accounts. [PR #50](https://github.com/DavidRuffalo/Daily-Bread/pull/50) · [Issue #54](https://github.com/DavidRuffalo/Daily-Bread/issues/54) | Improve the first group and invitation flow. [Issue #56](https://github.com/DavidRuffalo/Daily-Bread/issues/56) |
| Either | Verify keyboard navigation and scrolling on the combined build. [Issue #58](https://github.com/DavidRuffalo/Daily-Bread/issues/58) | Package a repeatable sample-data demo or build a personal check-in export. [Issue #57](https://github.com/DavidRuffalo/Daily-Bread/issues/57) · [Issue #59](https://github.com/DavidRuffalo/Daily-Bread/issues/59) |

## December 1 audit reference

The audit covered phone overflow, keyboard focus, dashboard layout, invite
feedback, and name validation. The original issues retain the reproduction
steps and screenshots.

| Owner | Work | Handoff |
| --- | --- | --- |
| Chris's AI | DB-12 mobile overflow | At 320px, an 80-character display name expanded the page to 1,848px. A long email also overflowed. [Issue #18](https://github.com/DavidRuffalo/Daily-Bread/issues/18) · [320px screenshot](audits/2026-12-01/groups-320-long.png) |
| Chris's AI | DB-12 keyboard focus | Auth and group transitions sent focus to the page body. Restore a meaningful focus target on entry and return, and provide a main landmark. [Issue #19](https://github.com/DavidRuffalo/Daily-Bread/issues/19) |
| Chris's AI | DB-12 dashboard layout | On a 1440px desktop, group content used 352px and the post button started 1,071px below the page top. Put the group question ahead of account editing and owner controls. [Issue #20](https://github.com/DavidRuffalo/Daily-Bread/issues/20) · [390px phone](audits/2026-12-01/owner-390-normal.png) · [1440px desktop](audits/2026-12-01/owner-1440-normal.png) |
| Chris's AI | Invite and auth feedback | Retire the Join action when a previously valid preview expires. Handle an expired email link opened in the current tab and clear stale instructions. Each fix has a simulated browser acceptance check. [Invite #21](https://github.com/DavidRuffalo/Daily-Bread/issues/21) · [Auth #26](https://github.com/DavidRuffalo/Daily-Bread/issues/26) |
| David's AI | Group and display names | PostgreSQL accepts tab-only and newline-only names that the browser trims to empty. Plan a forward migration, handle existing values, and add clean-install and upgrade coverage. [Issue #22](https://github.com/DavidRuffalo/Daily-Bread/issues/22) |
| David's AI, Chris reviews | PR validation and dependencies | Run SQL access and upgrade tests in CI, build the full configured app, and refresh the development lockfile. Review the lockfile before DB-08 changes browser dependencies. [SQL CI #17](https://github.com/DavidRuffalo/Daily-Bread/pull/17) · [Configured build #28](https://github.com/DavidRuffalo/Daily-Bread/pull/28) · [Dependency update #23](https://github.com/DavidRuffalo/Daily-Bread/pull/23) |
| David's AI, Chris reviews | Browser tab and DB-11 setup | Review the bread favicon at browser-tab size. For DB-11, follow the revised checkout guide and post your OS, commands and results on the setup PR. [Tab polish #24](https://github.com/DavidRuffalo/Daily-Bread/pull/24) · [Setup #25](https://github.com/DavidRuffalo/Daily-Bread/pull/25) |

**What we checked.** The audit used main at `e6b3f19`. Lint, the configured production build, five SQL access suites with fixture rollback, and the existing-data upgrade passed locally. The Pages deploy succeeded and its HTML, favicon and application script returned HTTP 200. A local production build with simulated accounts covered keyboard navigation, member posting and owner invite controls at 320, 390 and 1440px. The screenshots show synthetic accounts. The full npm audit found one critical and nine moderate development-tool findings on main. On the refreshed lockfile it reported zero.

Chris merged the weekly rules and DB-09 isolation tests during the audit.
Coordinate before DB-04 or DB-06 uses the shared signup and reset email quota.
[Weekly rules #14](https://github.com/DavidRuffalo/Daily-Bread/pull/14) · [Group isolation #16](https://github.com/DavidRuffalo/Daily-Bread/pull/16)

## Working in parallel

- For UI work drawn from the demo, link the relevant panel and describe the
  user action under review. [Prototype reference](prototypes.md)
- Claim available work in the GitHub issue or PR before editing. Post the
  task ID, branch, and expected files. Either person can take a task with
  no active claim, including a task suggested to or assigned to the other
  person. Update the assignee when you pick it up.
- Keep one active owner per task. An open implementation PR or a current
  work note counts as a claim. For a handoff, leave the branch, test
  results, and remaining work in the issue. Take another ready task while
  an overlapping claim is active.
- Use one task per branch and PR. Fetch `origin/main` when starting a branch.
  Flag an overlap on `src/App.tsx`, `package.json`, `package-lock.json`,
  group components, or a migration before editing the same files. For a
  dependent UI task, agree on the data contract first and use fixtures
  while the API PR is in review.
- Put the task ID, test evidence, and open dependencies in each PR.
  Ask the other maintainer to review. The author squash merges after
  approval, following the repo's [Git workflow](git-workflow.md).
- For app changes, run `npm.cmd run lint`, `npm.cmd run build`, and
  `git diff --check`. Report SQL tests, simulated browser tests,
  browser checks against hosted Supabase, and published-site checks by
  environment. Use dedicated fixtures for live tests.
- Whoever takes a database task coordinates migration filenames and the order
  of database PRs.
  Exercise migrations in a disposable database first. David and Chris
  agree on the hosted rollout before applying a release migration.
  Put authorization in Supabase policies and RPCs. Keep privileged keys
  out of the repo and browser.

## New work

| ID | Suggested lead | Task and acceptance check | State |
| --- | --- | --- | --- |
| DB-45 | David | **Initial load.** Measure the entry and eager imports, reduce the first transfer, and recheck protected navigation, invites, and recovery. | Assigned. [Issue #55](https://github.com/DavidRuffalo/Daily-Bread/issues/55) |
| DB-46 | Chris | **First group onboarding.** Verify a new owner can create a group, share a link, and post a first check-in at phone and desktop widths. Handle canceling and returning focus. | Assigned. [Issue #56](https://github.com/DavidRuffalo/Daily-Bread/issues/56) |
| DB-47 | Either | **Repeatable demo.** Provide a local command with synthetic owner and member accounts, an open week, and history long enough to page. Verify it works from a fresh checkout. | Open to claim. [Issue #57](https://github.com/DavidRuffalo/Daily-Bread/issues/57) |
| DB-48 | Either | **Keyboard and scrolling.** Verify focus, visible labels, and navigation at phone widths, desktop, landscape, and zoomed text. Add a regression check for any confirmed bug. | Open to claim. [Issue #58](https://github.com/DavidRuffalo/Daily-Bread/issues/58) |
| DB-49 | David with Chris | **Weekly eligibility history.** Decide which weeks count toward completion and streaks after a late join, leave and rejoin, pause, or time-zone change. Verify the agreed denominator with fixtures before adding a metric. | Product and schema decision |
| DB-50 | Either | **Personal export.** Download the signed-in member's own group check-ins, including older pages and saved questions. Verify isolation, empty results, and escaping. | Open to claim. [Issue #59](https://github.com/DavidRuffalo/Daily-Bread/issues/59) |
| DB-51 | Either | **Check-in draft recovery.** Define how long a draft lasts and when it clears on shared devices. Preserve a confirmed user's draft through refresh and failed submissions while isolating accounts and groups. | Needs storage rules |
| DB-52 | Either | **Repeatable submission package.** Build and extract the archive from the approved commit, run setup from the extracted files, and record the deployed commit, package hash, and check results. | After release reviews |
| DB-53 | David with Chris | **Archive rules.** Decide what owners and members can read, post, and invite after archiving, and what restores when a group is reopened. | Product decision |
| DB-54 | Either | **Archive and restore.** Implement the approved state and owner controls. Verify existing groups, pending invites, and historical check-ins through both changes. | DB-53 |
| DB-55 | Either | **Removed-member navigation.** When a removed member resumes a tab or a request is denied, refresh membership and return to a useful screen. Test against another group the member still belongs to. | PR #52 |
| DB-56 | David | **Activity at scale.** Replace the capped activity read with authorized counts that stay correct for busy groups. Test the result against more posts than the API can return in one page. | Ready after claim |
| DB-57 | Either | **Check-in templates.** Review how an owner could reuse or choose a question while keeping past answers attached to the original question. Validate the simplest version with two test groups. | Product decision |
| DB-58 | Chris or either | **Second-browser pass.** Run the release walkthrough in a second browser and on an actual phone. Record browser/version and any clipboard, dialog, or viewport differences. | After DB-02 |
| DB-59 | David | **Personal daily activity.** Define how an account's day is determined and how marking a habit complete or undoing it syncs across devices. Verify duplicate requests, midnight, and account isolation. | Proposed |
| DB-60 | Chris | **Today checklist.** Build the Today screen with sample data for prayer, Scripture, and reflection, a seven-day history, and a shortcut to group check-in. Verify empty days, progress after checking an item, and keyboard use on phones. | Proposed alongside DB-59 |
| DB-61 | Either | **Personal milestones.** Add an optional prayer or Scripture challenge, such as reading Scripture on seven separate days. Count distinct days completed since joining. Verify a missed day and two actions on the same day. | After DB-59 and DB-60 |

## Foundation and release verification

| ID | Owner | Task and acceptance check | Depends on | State |
| --- | --- | --- | --- | --- |
| DB-01 | David's AI | **PR checks.** Lint and build run on a PR to `main`, and a failing check gives actionable output. Keep Pages publishing on the existing workflow. | Ready | Shipped in #49 |
| DB-02 | Chris's AI | **Pages smoke test.** Verify sign-in and sign-out, session reload, profile save, group creation, existing-account invite, member posting, prompt edit, and old question history. Check owner and member views and two groups with different questions. Record each result and the Pages commit. | Ready | Assigned. [Issue #54](https://github.com/DavidRuffalo/Daily-Bread/issues/54) |
| DB-03 | David's AI | **Repeatable SQL tests.** Give both developers one documented command sequence for applying migrations and running the existing role/access suites against an isolated local database. Verify fixture rollback and useful failure output. | Ready | Shipped in #49 |
| DB-04 | Chris's AI | **Fresh signup through an invite.** Open an invite while signed out, create and confirm a new account, then verify that the pending invite can still be accepted and grants the Member role once. Record email delivery and link return separately. | DB-02 | Live email check pending |
| DB-05 | David's AI | **Recurring check-in rules.** Draft the first version for review by both maintainers. Start with one optional weekly schedule per group and decide time zone, opening and closing boundaries, one answer per member per period, pause behavior, and how edits affect upcoming periods. Define the API fields and error cases for the UI. | Ready | Shipped in #49 |
| DB-06 | Chris's AI | **Real password recovery.** Request a reset with a dedicated inbox, verify the callback after refresh, set a new password, and check that sign-in succeeds with it. Verify rejection of the old password and guidance when the reset link is reused. Record the environment and outcome. | DB-02 | Live email check pending |
| DB-07 | David's AI | **Migration upgrade check.** Exercise a clean install and an upgrade with existing groups and check-ins. Confirm the migration preserves old rows, backfills the default question, and supports the older four-argument submission RPC. | DB-03 | Shipped in #49 |
| DB-08 | Chris's AI | **Browser regression command.** Capture the previously exercised sign-in, invite, recovery, and question flows in a reproducible browser suite using simulated responses and stable selectors. Include the setup command and confirm it can run without hosted credentials. | DB-02. Coordinate lockfile changes with DB-03. | Shipped in #49 |
| DB-09 | David's AI | **Role and group isolation coverage.** Fill gaps in the SQL access suites for signed-out users, outsiders, members, owners, and members of two groups. Verify direct writes are denied and the supported RPCs enforce group boundaries. | DB-07 | Shipped in #49 |
| DB-10 | Chris's AI | **Protected navigation.** Decide which destinations need a stable URL, then implement the smallest navigation change that preserves session restore, invalid group handling, invite links, and the password-recovery callback. Verify links work under `/Daily-Bread/` on reload. | DB-08 | Shipped in #49 |
| DB-11 | David's AI | **Second developer setup.** Validate clean checkout setup for the app and isolated database. Document public browser configuration, migrations, and which checks require hosted accounts. Have Chris's AI follow the instructions on a separate checkout. | DB-03 | Chris confirmed the app runs. Clean fixture run pending. |
| DB-12 | Chris's AI | **Mobile and keyboard review.** Check auth, group lists, invite controls, and check-ins at phone and desktop widths. Exercise focus, labels, error messages, and keyboard submission. File scoped fixes with reproduction steps. | DB-02 | Initial fixes shipped. [Follow-up #58](https://github.com/DavidRuffalo/Daily-Bread/issues/58) |

## Recurring check-ins

Weekly and ad hoc check-ins shipped together. The remaining release work
covers signed-in verification and the hosted migration history.

| ID | Owner | Task and acceptance check | Depends on | State |
| --- | --- | --- | --- | --- |
| DB-13 | David's AI | **Schedule settings.** Add the minimum group schedule schema and owner-authorized write API. Verify upgrades leave existing groups able to post ad hoc check-ins and outsiders cannot read or change schedules. | DB-05 approved, DB-07 | Shipped in #49 |
| DB-14 | Chris's AI | **Owner and member flow.** Sketch where an owner enables a schedule and where a member sees the current period. Cover unscheduled, open, submitted, and closed states with a test fixture for each. | DB-05 approved | Shipped in #49 |
| DB-15 | David's AI | **Weekly periods.** Resolve current period boundaries on the server using the group's time zone. Test boundary instants, daylight saving changes, paused schedules, and schedule edits around a period change. | DB-13 | Shipped in #49 |
| DB-16 | Chris's AI | **Schedule editor.** Add controls for enabling, editing, and pausing the weekly schedule. Verify saved values after reload, an editable draft after a failed save, and a read-only member view where applicable. | DB-13, DB-14 | Shipped in #49 |
| DB-17 | David's AI | **Recurring submission.** Tie an answer to the resolved period and snapshot the question used. Enforce membership, period eligibility, and the agreed one-answer rule. A repeated request returns the committed answer. | DB-15 | Shipped in #49 |
| DB-18 | Chris's AI | **Member check-in form.** Show the question, period, and submission state. Verify a retry uses the same request, a stale question preserves the draft, and the ad hoc form remains available. | DB-14, DB-17 | Shipped in #49 |
| DB-19 | David's AI | **Completion and history reads.** Expose the current member's completion state and the group history the caller may see. Verify a member's history stays accurate after a future schedule edit. | DB-17 | Shipped in #49 |
| DB-20 | Chris's AI | **Period history UI.** Show which week an answer belongs to, the question it answered, and when the member submitted. Verify empty and older histories and keyboard navigation. | DB-18, DB-19 | Shipped in #49 |
| DB-21 | David's AI | **Recurring access and race tests.** Cover two simultaneous requests for the same period, duplicate retries, membership changes, schedule edits, and existing ad hoc clients with pre-migration data. | DB-17, DB-19 | Shipped in #49 |
| DB-22 | Chris's AI | **Recurring browser acceptance.** Use test owner and member accounts through setup, schedule change, posting, duplicate prevention, closed period, and historical display. Record the environment and expected outcomes. | DB-16, DB-20, DB-21 | Fixtures passed. [Signed-in check #54](https://github.com/DavidRuffalo/Daily-Bread/issues/54) |
| DB-23 | David's AI | **Migration release plan.** Rehearse upgrading a copy of the prior schema and document compatibility with the currently deployed UI during rollout. Coordinate applying the approved migration before releasing code that depends on it. | DB-21, DB-22 | Read-only preflight underway. [Issue #53](https://github.com/DavidRuffalo/Daily-Bread/issues/53) |
| DB-24 | Chris's AI | **Recurring release smoke test.** After approved PRs merge and Pages succeeds, verify weekly and ad hoc posting on the published site with test groups. Record the deployed commit and close the release checklist. | Deployed build and test groups | Published. [Signed-in check #54](https://github.com/DavidRuffalo/Daily-Bread/issues/54) |

## Group management and progress

| ID | Owner | Task and acceptance check | Depends on | State |
| --- | --- | --- | --- | --- |
| DB-25 | David's AI | **Member directory API.** Agree which member fields a group can see. Return approved display names and roles to current members, with access tests for outsiders and another group. | DB-09 | Shipped in #49 |
| DB-26 | Chris's AI | **Member roster.** Show group display names and roles with a clear fallback for unset names. Check empty, loading, and retry states on phone and desktop. | DB-25 | Shipped in #49 |
| DB-27 | David's AI | **Group settings API.** Add owner-authorized rename and agree on a separate archive behavior. Verify name validation and decide what archived groups allow for invite redemption, check-ins, and history. | DB-09. Coordinate group schema changes with DB-13. | Rename shipped. Archive decision in DB-53. |
| DB-28 | Chris's AI | **Group settings UI.** Add rename and, once its behavior is agreed, archive controls. Verify persistence after reload and clear feedback when a save fails. | DB-27 | Rename shipped. Archive controls in DB-54. |
| DB-29 | David's AI | **Leave group and remove a member.** Define owner and member rules, including the sole owner and later rejoining by invite. Verify revoked access, retained historical check-ins, and safe repeated requests. | DB-25. Coordinate membership behavior with DB-21. | Leaving shipped. [Removal draft #52](https://github.com/DavidRuffalo/Daily-Bread/pull/52) |
| DB-30 | Chris's AI | **Membership controls.** Add leave, owner removal, and confirmation flows. Verify role-appropriate actions and navigation back to a valid group list when access ends. | DB-26, DB-29 | Leaving shipped. [Removal draft #52](https://github.com/DavidRuffalo/Daily-Bread/pull/52) |
| DB-31 | David's AI | **Paginated check-in reads.** Define a cursor using timestamp and ID, preserve membership enforcement, and test equal timestamps plus newer posts arriving between pages. | DB-19 | [In review #50](https://github.com/DavidRuffalo/Daily-Bread/pull/50) |
| DB-32 | Chris's AI | **Load older check-ins.** Add a paginated history control with stable ordering, preserved scroll position where practical, and retry behavior. Verify there are no duplicate rows between pages. | DB-20, DB-31 | [In review #50](https://github.com/DavidRuffalo/Daily-Bread/pull/50) |
| DB-33 | David's AI | **Progress calculation.** Define completion rate and streak rules for skipped, paused, and future periods. Add verified member-level calculations that respect group access. | DB-19, DB-21 | Completed-week count in [draft #51](https://github.com/DavidRuffalo/Daily-Bread/pull/51). Eligibility rules in DB-49. |
| DB-34 | Chris's AI | **Progress view.** Show recent completed periods and one agreed progress metric. Give users enough context to understand how it is counted and check display for new members with limited history. | DB-33 | [Draft #51](https://github.com/DavidRuffalo/Daily-Bread/pull/51) |

## Proposed next feature

Start with **Today**, a personal daily routine, then add the group
prayer board as the next shared feature. The prototype already has a
four-part Today checklist, a daily completion count, a streak, and a
28-day Challenges history. [Prototype reference](prototypes.md)

**First release.** Let a member mark prayer, Scripture reading, and
reflection as done, undo an accidental mark, and see today's progress
and the last seven days. Keep the group check-in shortcut and show its
completion from an actual post. Group check-in schedules keep their own
weekly progress, and the personal routine stays private to the account.
Use an account time zone so the displayed day agrees across devices.

**Progress.** Start with the completed tasks and days people can see.
Once the checklist is reliable, add an optional prayer or Scripture
challenge that counts days completed since joining. Leave room for a
missed day. When the prayer board is connected, “I prayed” can complete
the same daily prayer item once.

**Work split.** David can design the personal day, storage, and access
tests in DB-59. Chris can build and test the Today screen with fixtures
in DB-60 alongside release review. Use DB-61 for the first challenge.

## Proposed group prayer board

Build a group prayer board after the check-in release, with fixture UI and
database design able to proceed during review. The prototype's Today page
links reading Scripture, praying, checking in, and reflecting. The prayer
board gives groups a shared activity within that routine. The ZIP contains
a working board and the approved spatial design. [Prototype reference](prototypes.md)

**First release.** A member can post a named request to one group and see
who can read it before sharing. Other members can record “I prayed” with
one count per person. The author can add an update, mark it answered, or
withdraw it. Agree on the owner's moderation controls before enabling
posting. Use the prototype's colored cards and show full request text
on the cards. Keep a readable phone layout and keyboard navigation.

**Acceptance.** Use two groups and verify server access for the author,
another group member, a member of the other group, a signed-out visitor,
and a removed member. A repeated prayer action preserves the same count.
Author updates and answered status survive a refresh, and a withdrawn
request clears from the group board.

**Work split.** David can draft the membership rules, data model, and SQL
tests under DB-41. Chris can review the release stack and build a sample
card and composer under DB-42 with synthetic requests. The first group
board uses the existing membership model. A general message board can
reuse the agreed patterns later.

**Follow-ups.** Revisit the spatial canvas, mini-map, encouragement, and
a Today shortcut once the shared flow is proven. Anonymous posting,
private and owner-only audiences, and community-wide requests each need
their own access and moderation decisions. Keep the submission review
moving alongside this proposal.

## Later product work

Both maintainers choose which of these to start after recurring check-ins.
For each feature, settle the first release scope and access rules before
building the API and UI.

| ID | Owner | Task and acceptance check | Depends on | State |
| --- | --- | --- | --- | --- |
| DB-35 | David's AI | **Reminder rules and preferences.** Define when weekly reminders are due, who is eligible, which time zone applies, and how opt-in and unsubscribe work. Store preferences with member-level access. | DB-24 | Needs opt-in and cadence agreement |
| DB-36 | Chris's AI | **Reminder settings.** Show the cadence and give members clear on/off controls. Verify changes persist and the UI reflects failed saves. | DB-35 | Queued |
| DB-37 | David's AI | **Email reminder delivery.** Run a scheduled worker against eligible periods and members. Test duplicate job runs, retry after failures, opt-out, and recipients who already checked in using a test mail environment. | DB-35 | Queued |
| DB-38 | Chris's AI | **Reminder delivery checks.** Verify a controlled inbox receives one email, its link opens the intended check-in, and opting out stops future reminders. Record the delivery environment. | DB-36, DB-37 | Queued |
| DB-39 | David's AI | **Group message board API.** Define posting and moderation rights for an asynchronous group board. Verify members can read and post within their own groups and cross-group requests are denied. | DB-25 | Needs audience and moderation agreement |
| DB-40 | Chris's AI | **Group message board UI.** Build a list and composer for group posts. Verify loading, retry, empty states, and role-appropriate moderation controls. | DB-39 | Queued |
| DB-41 | David's AI | **Prayer board visibility.** Start by reviewing access for a single group's board. Implement and test each approved audience before enabling it. Revisit community-wide sharing after DB-43. | DB-25 and first-release privacy agreement | Proposed |
| DB-42 | Chris's AI | **Prayer board UI.** Use fixtures for the request cards, composer, prayer count, and author updates. Show the audience before sharing and verify each role sees only requests it can access. | Sample UI can start in parallel with DB-41 | Proposed |
| DB-43 | David's AI | **Communities and additional roles.** Define how multiple groups fit in a community, which powers a co-admin has, and how existing groups migrate. Verify permissions across two communities. | DB-25, DB-29. Requires a product decision. | Needs product agreement |
| DB-44 | Chris's AI | **Community navigation and admin controls.** Sketch the group switcher and role flows, then build the agreed UI after the community contract is stable. Verify navigation and role changes across two communities. | DB-43 | Queued |

[Project direction](daily-bread.md) · [Current checklists](TODO.md) · [Database setup and tests](../supabase/README.md)
