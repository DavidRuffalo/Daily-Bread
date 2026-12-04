# Database changes

SQL migrations are kept in `migrations/` so database changes can be reviewed
with the feature that uses them. Adding a migration file does not apply it
to the hosted Supabase project.

To run a local Supabase stack, the concurrency tests in Docker, or the app
against a local database, see
[local database development](../docs/redesign/local-development.md).

> The `20261203*_redesign_*` migrations are **not applied to hosted Supabase**.
> A `migration up --remote` run from a branch that contains them would apply
> them. Get approval first and follow
> [the cutover plan](../docs/redesign/technical-designs/TD-01-backend-and-data-model.md).

## Run the SQL access suites locally

Use the same Node.js toolchain as the app. From the repository root, run:

```powershell
npm.cmd ci --prefix supabase/tests
npm.cmd test --prefix supabase/tests
```

On macOS or Linux, use `npm` without `.cmd`. After installing once, rerun
the test command when changing a migration or suite.

Each run creates an in-memory PostgreSQL database with [PGlite](https://pglite.dev/docs/).
It applies the migrations in filename order, runs each `*_access.sql` and
`redesign_*.sql` suite, and checks that the test rows roll back after each
one. A failure prints the
migration or suite filename, the error, and the SQLSTATE when available.

The group isolation suite checks a user who owns one group, joins a
second through an invitation, and stays outside a third. It covers
separate questions and history, owner permissions, request retries,
and access after the user loses one membership.

The same command also tests the check-in question upgrade in a second
in-memory database. It creates groups and check-ins on the old schema,
then applies the question migration and checks that the original rows
are preserved, the default question is backfilled, and four-argument
posting and retries still work.

The runner uses a minimal Auth schema and synthetic user identities to
exercise database permissions and RPCs. It runs without Docker or Supabase
credentials. Use the hosted SQL instructions below and the feature browser
checklists when verifying the hosted environment and real account flows.

## Profiles

`migrations/20261110000000_create_profiles.sql` adds:

| Column | Purpose |
| --- | --- |
| `id` | Same UUID as the account in `auth.users`; one profile per account. |
| `display_name` | Optional name, trimmed and between 1 and 80 characters when set. |
| `created_at` | Time the profile row was created. |

Existing accounts get a profile with an unset name. A database trigger
creates a profile for each new account. Deleting an account also deletes
its profile.

Signed-in users can read their own profile and update only `display_name`.
Row-level security restricts which row they can access; column grants
protect `id` and `created_at`. Browser clients cannot insert or delete
profiles, and signed-out clients have no profile access.

## Groups

`migrations/20261110010000_create_groups.sql` adds `groups`, `group_members`,
and the `create_group(group_name text, group_id uuid)` RPC. Group names are
trimmed and must contain 1 to 80 characters. Names are not unique. The RPC
assigns the authenticated caller as creator and owner in one transaction.
The caller supplies a UUID so retrying the same ID and name returns the
original group; an ID belonging to another creator cannot be reused or read.

Both tables have RLS and only SELECT grants for authenticated clients.
Users can read groups they belong to and only their own membership rows.
The membership policy does not query groups, avoiding recursive policies.
There are no direct client writes or role changes. The create RPC
uses a fixed empty search path, qualified table names, an explicit identity
check, and EXECUTE granted only to authenticated users. The invite RPC
described below is the supported way for another account to join.

Deleting an account administratively removes its memberships and groups it
created; deleting a group removes its memberships. No account/group deletion
UI or ownership transfer is included. The unique owner index permits at most
one owner per group; the create RPC ensures every newly created group has one.

Run the rolled-back role/access checks with:

```powershell
npx.cmd supabase db query --remote=<project-ref> --file supabase/tests/groups_access.sql --yes
```

These fixtures also force owner insertion to fail to check atomic rollback,
and test retrying an ID without duplicating the group. As with profile tests,
these checks impersonate database roles; they do not test browser sessions
or the HTTP API. See [the groups PR plan](../docs/group-creation.md) for the
browser checklist and feature boundaries.

On November 10, 2026, both migrations and both access-test files passed in
isolated PGlite. The groups migration was then applied to the configured
hosted `daily-bread` project and recorded in migration history. Hosted
groups access tests passed and rolled back all fixture changes. Follow-up
read-only verification confirmed RLS on both tables, authenticated-only
creation, denied direct membership inserts, and zero fixture users or group
rows remaining before browser testing. David subsequently verified group
creation and the Owner label, persistence after reload, group detail/back
navigation, and separate groups across two accounts. Offline creation
retained the draft and allowed a successful retry with one group listed;
offline group loading showed feedback and recovered through Retry loading
groups without a page reload. An 81-character name was rejected, and
spaces-only input kept Create group disabled. The planned local browser
checks are complete; the deployed groups UI is still unverified.

## Group invites

`migrations/20261110020000_create_group_invites.sql` adds `group_invites`
with one row per group. The row stores a SHA-256 hash of a random token,
creation time, and expiry. The raw token is returned only when creating
a link. The table has RLS enabled and no direct browser grants.

| RPC | Access and behavior |
| --- | --- |
| `create_group_invite(target_group_id)` | Owner only. Creates a reusable seven-day link and replaces the previous link. |
| `revoke_group_invite(target_group_id)` | Owner only. Removes the current invite; existing memberships remain. Safe to repeat. |
| `preview_group_invite(invite_token)` | Signed-in holder of a valid link. Returns the group name, ID, expiry, and whether the caller already belongs. Does not join. |
| `join_group_by_invite(invite_token)` | Signed-in holder of a valid link. Adds the caller as member and returns the group. Existing membership and owner roles remain unchanged. |

Each function has an empty search path, checks the authenticated identity,
and has EXECUTE granted only to authenticated users. The join locks and
rechecks the invite before inserting membership, so a previously rendered
preview cannot bypass later expiry or revocation. The membership primary
key prevents duplicate joins. Deleting a group cascades to its invite.

Run the rolled-back access checks with:

```powershell
npx.cmd supabase db query --remote=<project-ref> --file supabase/tests/group_invites_access.sql --yes
```

On November 11, 2026, all three migrations and all three SQL access tests
passed in isolated PGlite. The invite migration was then applied to hosted
`daily-bread`; hosted invite access tests passed and rolled back their
fixture changes. A read-only follow-up confirmed migration history, RLS,
denied direct invite reads, authenticated-only join execution, zero fixture
users, and zero stored invites before live browser testing.

Automated browser checks with simulated Supabase responses passed for the
invite UI, authentication transitions, retry handling, and invalid-link
feedback. On November 12, 2026, David also verified the existing-account
invite flow against live Auth and the hosted API: owner link creation,
joining as Member on a second account, persistence after refresh, the
already-member message, revocation feedback, and retained membership after
revocation. The deployed invite UI and fresh signup through an invite remain
unverified. See [the invite feature notes](../docs/group-invites.md).

## Group check-ins

`migrations/20261112000000_create_group_check_ins.sql` adds `check_ins` and
`submit_check_in(target_group_id, check_in_id, check_in_status, check_in_note)`.
Both owners and members can submit `on_track` or `needs_support` with a
nonblank update of up to 1,000 characters. The server derives the author
from Auth, copies that account's current display name (or `Group member`),
and assigns the posting time. No email addresses are copied into check-ins.
Historical author names remain unchanged after profile edits.

RLS permits reading only check-ins in groups the caller currently belongs
to. The table has SELECT grants only for authenticated clients. Posting is
through the authenticated-only RPC, which checks and locks membership
before inserting. No client may directly insert, edit, delete, or move
check-ins, including their own. The request UUID makes retrying the same
payload return its original row; changing the author, group, status, or note
cannot reuse that ID. Deleting a group or author administratively cascades
to the corresponding check-ins. Removing membership revokes reading and
posting access while retaining that author's existing posts.

Run the rolled-back access checks with:

```powershell
npx.cmd supabase db query --remote=<project-ref> --file supabase/tests/check_ins_access.sql --yes
```

On November 12, 2026, all four migrations and SQL access suites passed in
isolated PGlite. The check-in migration was then applied and recorded on
hosted `daily-bread`. Hosted check-in access tests passed and rolled back
all fixtures. A read-only follow-up confirmed RLS, authenticated-only RPC
execution, denied direct inserts, zero fixture accounts, and zero check-ins
before live browser testing. Temporary automated browser checks with
simulated Supabase responses also passed. David then verified live posting,
reload persistence, shared owner/member history and posting, separate group
histories, and an offline post that retained both draft fields and succeeded
once after reconnecting. The planned local/live check-in checks are complete;
the deployed check-in UI remains pending. See
[the check-in feature notes](../docs/group-check-ins.md).

## Name whitespace

`migrations/20261202000000_align_name_whitespace.sql` aligns group and
display name validation with the browser's `trim()`. The group RPC trims
its input before validating or retrying a request. Profile writes accept
an unset name or a trimmed name of 1 to 80 characters.

The upgrade trims padded names, clears whitespace-only profile names, and
labels whitespace-only groups `Untitled group`. Groups keep their IDs and
memberships. Check-in history keeps the displayed author name captured at
posting time. A new post from an unset profile uses `Group member`.

Before applying this migration to a shared project, review how many names
each cleanup would affect and confirm the fallback label with both
maintainers. The local SQL runner exercises the cleanup against legacy
rows and checks that the historical snapshots survive.

## Apply and verify

### Check-in questions

`migrations/20261118000000_add_check_in_prompts.sql` adds a default question
to each group and snapshots the question on check-ins. Only owners may use
`set_check_in_prompt(target_group_id, new_prompt)`. The updated
`submit_check_in` accepts optional `expected_prompt` to reject stale forms
while preserving committed retries. Existing four-argument calls still work.

The migration was applied to hosted `daily-bread` on November 18, 2026.
When setting up another environment, apply it before using the new UI,
then run the rolled-back checks:

```powershell
npx.cmd supabase db query --remote=<project-ref> --file supabase/tests/check_in_prompts_access.sql --yes
```

All five migrations and all five SQL access suites passed locally in
isolated PGlite on November 18, 2026. The prompt and existing check-in access
suites also passed on hosted Supabase. A read-only follow-up verified
migration history, RLS, RPC grants, denied direct edits, backfilled questions,
unchanged real row counts, and zero remaining fixture accounts. Later browser
checks against hosted Supabase verified owner edits, member posting,
historical questions, and separate questions after switching groups and
reloading. The published-site smoke check is tracked as DB-02.
[Browser verification](../docs/check-in-prompts.md) · [Shared backlog](../docs/parallel-backlog.md)

### Migration commands

After reviewing the migration:

1. Authenticate the Supabase CLI with `npx.cmd supabase login`.
2. From the repository root, apply migrations to the intended project with
   `npx.cmd supabase migration up --remote=<project-ref> --yes`.
   This also records the migration in Supabase's migration history. It uses
   a transaction so an error rolls back the change. If `profiles` already
   exists, inspect the existing schema before proceeding.
3. Run `tests/profiles_access.sql` in the development project with
   `npx.cmd supabase db query --remote=<project-ref> --file supabase/tests/profiles_access.sql --yes`.
   It creates synthetic fixture users, checks the trigger and access rules,
   and rolls back all test changes. If it errors, issue `rollback;` before
   running more SQL in that session.
4. Check that existing accounts have profile rows. Test a fresh signup to
   confirm that Supabase Auth still works and creates the new profile.

Use `npm`/`npx` without `.cmd` on macOS or Linux. The placeholder project ref
must match the app's configured Supabase project. The CLI login is separate
from signing in to the app, and no secret credentials belong in Git.

The SQL access test impersonates database roles and user IDs inside a
trusted database session. It does not test browser authentication or the
Supabase HTTP API. Test access from two signed-in browser accounts when the
profile form is connected.

On November 10, 2026, the migration, existing-account backfill, and access
checks passed in an isolated PGlite PostgreSQL engine with a minimal Auth
schema. The migration was then applied through the Supabase CLI to the
hosted `daily-bread` project matched to the app configuration, and the
migration-history record was verified. Hosted SQL access checks passed,
including profile creation for fixture accounts, and their transaction
rolled back successfully. A read-only check confirmed two real accounts,
two profiles, no missing profiles, enabled RLS, the intended grants, the
signup trigger, and no remaining fixture accounts. David verified browser
profile loading and saving, persistence after reload, clearing the name, and
read/update isolation across two signed-in accounts. An offline save retained
the draft and previous saved heading, displayed feedback, and allowed a
successful retry after reconnecting; the new name persisted after reload.
David then verified that a fresh signup through Supabase Auth could load its
empty profile form. A final hosted read-only check confirmed three accounts,
three profiles, no missing profiles, and the migration-history record.
David also verified that a blocked profile-load request displayed an error
and retry button, and that removing the block and retrying restored the
saved profile without refreshing. The deployed profile UI has not yet
been verified.

References: [Supabase profiles](https://supabase.com/docs/guides/auth/managing-user-data),
[row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security),
[column permissions](https://supabase.com/docs/guides/database/postgres/column-level-security),
and [database functions](https://supabase.com/docs/guides/database/functions).

## Weekly check-in schedules

The DB-13 migration adds a weekly schedule for groups whose owners choose to
enable one. `get_weekly_check_in` returns the current question and schedule
view for a member. `set_weekly_check_in_schedule` lets the owner enable, pause,
resume, or change the zone while paused. Send the revision returned by the
previous read or write, or null when enabling for the first time. A stale
revision returns `PT409` with `weekly_schedule_changed` in the details.

Start and pause times use the group's named time zone. The access suite
checks owner and member behavior, stale settings, and the two Chicago
daylight-saving boundaries. DB-17 adds weekly answers. Current check-ins
still post through `submit_check_in`. [Weekly rules](../docs/weekly-check-in-rules.md)

## Weekly check-in history

`get_weekly_check_in` shows `submitted` and returns `my_check_in_id` when
the caller has answered the current period. The history page can query
`group_check_in_history` with the same group filter and ordering as the
existing feed. The view uses the caller's access to the underlying rows.
Weekly answers include the saved `weekly_period` and `prompt`. Ad hoc
answers have a null `weekly_period`.

## Run the concurrent weekly check-in tests

Use a fresh disposable UTF8 PostgreSQL instance on `127.0.0.1` with a superuser
that can create the test roles and schema. The test leaves fixtures in that
instance for inspection. Discard the instance when finished.

Set `DAILY_BREAD_TEST_DATABASE_URL` to a `postgresql://` connection string for
that local test database, then run from the repo root.

```powershell
npm.cmd ci --prefix supabase/tests
npm.cmd run test:concurrency --prefix supabase/tests
```

Two client connections exercise different request IDs in one week and
identical retries. The test waits until PostgreSQL reports that the second
connection is blocked by the first before committing. It also checks a
prompt edit competing with a schedule save, stale concurrent schedule
changes, and an ad hoc post made before the weekly migrations.
