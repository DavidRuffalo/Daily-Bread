# Daily Bread Parallel Backlog

David's AI owns database changes, check-in rules, and PR validation. Chris's
AI owns browser verification, UI work, and the release checklist. Each row
has one AI owner. David and Chris review each other's PRs and make product
decisions together.

Start from updated `origin/main`. On December 1, 2026, the check-in question
PR merged at `2a32978`, and the Pages workflow succeeded for that commit.
The live browser check against hosted Supabase already confirmed that groups
keep separate questions. The published app has its own smoke check below.
[PR #10](https://github.com/DavidRuffalo/Daily-Bread/pull/10) · [Pages deployment](https://github.com/DavidRuffalo/Daily-Bread/actions/runs/46802900651) · [Published app](https://davidruffalo.github.io/Daily-Bread/)

## December 1 audit and assignments

Chris, start with the mobile overflow in #18. Then take #19 before the dashboard layout in #20. Those changes share `App.tsx`. The invitation fix can proceed independently. Each issue has its own branch suggestion, reproduction steps, and acceptance checks. David's AI owns the database and CI work.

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

**Still open.** Chris owns the signed-in published-site smoke check in DB-02. Coordinate before DB-04 or DB-06 uses the shared signup/reset email quota. Chris merged the weekly rules and DB-09 isolation tests during the audit. The merged SQL runner now covers six access suites. [Weekly rules #14](https://github.com/DavidRuffalo/Daily-Bread/pull/14) · [Group isolation #16](https://github.com/DavidRuffalo/Daily-Bread/pull/16)

## First two assignments

| Owner | Task | Branch | Deliverable |
| --- | --- | --- | --- |
| David's AI | DB-01 Add PR checks | `feature/pr-checks` | Add a separate GitHub Actions workflow that installs from the lockfile and runs lint and build on PRs to `main`. Verify it on the PR and link the run. |
| Chris's AI | DB-02 Verify the published app | `docs/deployed-smoke-checks` | Use separate owner and member test accounts to exercise the published app. Record the deployed commit and results in `docs/deployed-smoke-checks.md`. |

DB-01 works in a new workflow file. DB-02 works in its own verification
notes. If DB-02 finds a bug, record the steps, impact, and affected files
so the fix can get its own task and branch.

## Working in parallel

- For UI work drawn from the demo, link the relevant panel and describe the
  user action under review. [Prototype reference](prototypes.md)
- Send each other the task ID, branch, and files you expect to touch when
  you start. Claim work in the shared backlog or the task's PR so the same
  task has one active owner. Track each task as queued, in progress,
  blocked, in review, or done.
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
- David's AI coordinates migration filenames and the order of database PRs.
  Exercise migrations in a disposable database first. David and Chris
  agree on the hosted rollout before applying a release migration.
  Put authorization in Supabase policies and RPCs. Keep privileged keys
  out of the repo and browser.

## Current app verification and development setup

After the first two tasks, keep moving through the work each AI owns.
David's AI can start the recurring check-in contract while Chris's AI
works through the live email checks.

| ID | Owner | Task and acceptance check | Depends on |
| --- | --- | --- | --- |
| DB-01 | David's AI | **PR checks.** Lint and build run on a PR to `main`, and a failing check gives actionable output. Keep Pages publishing on the existing workflow. | Ready |
| DB-02 | Chris's AI | **Pages smoke test.** Verify sign-in and sign-out, session reload, profile save, group creation, existing-account invite, member posting, prompt edit, and old question history. Check owner and member views and two groups with different questions. Record each result and the Pages commit. | Ready |
| DB-03 | David's AI | **Repeatable SQL tests.** Give both developers one documented command sequence for applying migrations and running the existing role/access suites against an isolated local database. Verify fixture rollback and useful failure output. | Ready |
| DB-04 | Chris's AI | **Fresh signup through an invite.** Open an invite while signed out, create and confirm a new account, then verify that the pending invite can still be accepted and grants the Member role once. Record email delivery and link return separately. | DB-02 |
| DB-05 | David's AI | **Recurring check-in rules.** Draft the first version for review by both maintainers. Start with one optional weekly schedule per group and decide time zone, opening and closing boundaries, one answer per member per period, pause behavior, and how edits affect upcoming periods. Define the API fields and error cases for the UI. | Ready |
| DB-06 | Chris's AI | **Real password recovery.** Request a reset with a dedicated inbox, verify the callback after refresh, set a new password, and check that sign-in succeeds with it. Verify rejection of the old password and guidance when the reset link is reused. Record the environment and outcome. | DB-02 |
| DB-07 | David's AI | **Migration upgrade check.** Exercise a clean install and an upgrade with existing groups and check-ins. Confirm the migration preserves old rows, backfills the default question, and supports the older four-argument submission RPC. | DB-03 |
| DB-08 | Chris's AI | **Browser regression command.** Capture the previously exercised sign-in, invite, recovery, and question flows in a reproducible browser suite using simulated responses and stable selectors. Include the setup command and confirm it can run without hosted credentials. | DB-02. Coordinate lockfile changes with DB-03. |
| DB-09 | David's AI | **Role and group isolation coverage.** Fill gaps in the SQL access suites for signed-out users, outsiders, members, owners, and members of two groups. Verify direct writes are denied and the supported RPCs enforce group boundaries. | DB-07 |
| DB-10 | Chris's AI | **Protected navigation.** Decide which destinations need a stable URL, then implement the smallest navigation change that preserves session restore, invalid group handling, invite links, and the password-recovery callback. Verify links work under `/Daily-Bread/` on reload. | DB-08 |
| DB-11 | David's AI | **Second developer setup.** Validate clean checkout setup for the app and isolated database. Document public browser configuration, migrations, and which checks require hosted accounts. Have Chris's AI follow the instructions on a separate checkout. | DB-03 |
| DB-12 | Chris's AI | **Mobile and keyboard review.** Check auth, group lists, invite controls, and check-ins at phone and desktop widths. Exercise focus, labels, error messages, and keyboard submission. File scoped fixes with reproduction steps. | DB-02 |

## Recurring check-ins

Keep the current ad hoc check-in available. The first recurring release
adds a weekly check-in alongside it. Both maintainers review DB-05 before
implementation. Chris's AI can sketch both user flows from that contract
while David's AI builds the database changes.

| ID | Owner | Task and acceptance check | Depends on |
| --- | --- | --- | --- |
| DB-13 | David's AI | **Schedule settings.** Add the minimum group schedule schema and owner-authorized write API. Verify upgrades leave existing groups able to post ad hoc check-ins and outsiders cannot read or change schedules. | DB-05 approved, DB-07 |
| DB-14 | Chris's AI | **Owner and member flow.** Sketch where an owner enables a schedule and where a member sees the current period. Cover unscheduled, open, submitted, and closed states with a test fixture for each. | DB-05 approved |
| DB-15 | David's AI | **Weekly periods.** Resolve current period boundaries on the server using the group's time zone. Test boundary instants, daylight saving changes, paused schedules, and schedule edits around a period change. | DB-13 |
| DB-16 | Chris's AI | **Schedule editor.** Add controls for enabling, editing, and pausing the weekly schedule. Verify saved values after reload, an editable draft after a failed save, and a read-only member view where applicable. | DB-13, DB-14 |
| DB-17 | David's AI | **Recurring submission.** Tie an answer to the resolved period and snapshot the question used. Enforce membership, period eligibility, and the agreed one-answer rule. A repeated request returns the committed answer. | DB-15 |
| DB-18 | Chris's AI | **Member check-in form.** Show the question, period, and submission state. Verify a retry uses the same request, a stale question preserves the draft, and the ad hoc form remains available. | DB-14, DB-17 |
| DB-19 | David's AI | **Completion and history reads.** Expose the current member's completion state and the group history the caller may see. Verify a member's history stays accurate after a future schedule edit. | DB-17 |
| DB-20 | Chris's AI | **Period history UI.** Show which week an answer belongs to, the question it answered, and when the member submitted. Verify empty and older histories and keyboard navigation. | DB-18, DB-19 |
| DB-21 | David's AI | **Recurring access and race tests.** Cover two simultaneous requests for the same period, duplicate retries, membership changes, schedule edits, and existing ad hoc clients with pre-migration data. | DB-17, DB-19 |
| DB-22 | Chris's AI | **Recurring browser acceptance.** Use test owner and member accounts through setup, schedule change, posting, duplicate prevention, closed period, and historical display. Record the environment and expected outcomes. | DB-16, DB-20, DB-21 |
| DB-23 | David's AI | **Migration release plan.** Rehearse upgrading a copy of the prior schema and document compatibility with the currently deployed UI during rollout. Coordinate applying the approved migration before releasing code that depends on it. | DB-21, DB-22 |
| DB-24 | Chris's AI | **Recurring release smoke test.** After approved PRs merge and Pages succeeds, verify weekly and ad hoc posting on the published site with test groups. Record the deployed commit and close the release checklist. | DB-23, merged UI, successful Pages run |

## Group management and progress

| ID | Owner | Task and acceptance check | Depends on |
| --- | --- | --- | --- |
| DB-25 | David's AI | **Member directory API.** Agree which member fields a group can see. Return approved display names and roles to current members, with access tests for outsiders and another group. | DB-09 |
| DB-26 | Chris's AI | **Member roster.** Show group display names and roles with a clear fallback for unset names. Check empty, loading, and retry states on phone and desktop. | DB-25 |
| DB-27 | David's AI | **Group settings API.** Add owner-authorized rename and agree on a separate archive behavior. Verify name validation and decide what archived groups allow for invite redemption, check-ins, and history. | DB-09. Coordinate group schema changes with DB-13. |
| DB-28 | Chris's AI | **Group settings UI.** Add rename and, once its behavior is agreed, archive controls. Verify persistence after reload and clear feedback when a save fails. | DB-27 |
| DB-29 | David's AI | **Leave group and remove a member.** Define owner and member rules, including the sole owner and later rejoining by invite. Verify revoked access, retained historical check-ins, and safe repeated requests. | DB-25. Coordinate membership behavior with DB-21. |
| DB-30 | Chris's AI | **Membership controls.** Add leave, owner removal, and confirmation flows. Verify role-appropriate actions and navigation back to a valid group list when access ends. | DB-26, DB-29 |
| DB-31 | David's AI | **Paginated check-in reads.** Define a cursor using timestamp and ID, preserve membership enforcement, and test equal timestamps plus newer posts arriving between pages. | DB-19 |
| DB-32 | Chris's AI | **Load older check-ins.** Add a paginated history control with stable ordering, preserved scroll position where practical, and retry behavior. Verify there are no duplicate rows between pages. | DB-20, DB-31 |
| DB-33 | David's AI | **Progress calculation.** Define completion rate and streak rules for skipped, paused, and future periods. Add verified member-level calculations that respect group access. | DB-19, DB-21 |
| DB-34 | Chris's AI | **Progress view.** Show recent completed periods and one agreed progress metric. Give users enough context to understand how it is counted and check display for new members with limited history. | DB-33 |

## Later product work

Both maintainers choose which of these to start after recurring check-ins.
For each feature, settle the first release scope and access rules before
building the API and UI.

| ID | Owner | Task and acceptance check | Depends on |
| --- | --- | --- | --- |
| DB-35 | David's AI | **Reminder rules and preferences.** Define when weekly reminders are due, who is eligible, which time zone applies, and how opt-in and unsubscribe work. Store preferences with member-level access. | DB-24 |
| DB-36 | Chris's AI | **Reminder settings.** Show the cadence and give members clear on/off controls. Verify changes persist and the UI reflects failed saves. | DB-35 |
| DB-37 | David's AI | **Email reminder delivery.** Run a scheduled worker against eligible periods and members. Test duplicate job runs, retry after failures, opt-out, and recipients who already checked in using a test mail environment. | DB-35 |
| DB-38 | Chris's AI | **Reminder delivery checks.** Verify a controlled inbox receives one email, its link opens the intended check-in, and opting out stops future reminders. Record the delivery environment. | DB-36, DB-37 |
| DB-39 | David's AI | **Group message board API.** Define posting and moderation rights for an asynchronous group board. Verify members can read and post within their own groups and cross-group requests are denied. | DB-25 |
| DB-40 | Chris's AI | **Group message board UI.** Build a list and composer for group posts. Verify loading, retry, empty states, and role-appropriate moderation controls. | DB-39 |
| DB-41 | David's AI | **Prayer board visibility.** Define who can read group, admin-only, and private requests. Implement and test access for each agreed scope before enabling posting. Revisit community-wide sharing after DB-43. | DB-39 |
| DB-42 | Chris's AI | **Prayer board UI.** Make the selected audience clear before posting. Verify each role sees the requests it can access and gets clear feedback when changing visibility. | DB-41 |
| DB-43 | David's AI | **Communities and additional roles.** Define how multiple groups fit in a community, which powers a co-admin has, and how existing groups migrate. Verify permissions across two communities. | DB-25, DB-29. Requires a product decision. |
| DB-44 | Chris's AI | **Community navigation and admin controls.** Sketch the group switcher and role flows, then build the agreed UI after the community contract is stable. Verify navigation and role changes across two communities. | DB-43 |

[Project direction](daily-bread.md) · [Current checklists](TODO.md) · [Database setup and tests](../supabase/README.md)
