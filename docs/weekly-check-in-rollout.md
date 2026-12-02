# Weekly check-in rollout

The backend PRs are stacked in order. [Schedule #32](https://github.com/DavidRuffalo/Daily-Bread/pull/32) · [Periods #33](https://github.com/DavidRuffalo/Daily-Bread/pull/33) · [Submission #34](https://github.com/DavidRuffalo/Daily-Bread/pull/34) · [History #35](https://github.com/DavidRuffalo/Daily-Bread/pull/35) · [Concurrency #36](https://github.com/DavidRuffalo/Daily-Bread/pull/36)

## Before applying migrations

- Record the release commit, the target Supabase project, and its applied
  migration versions. Compare them with the migration list on the release
  commit. If name validation #31 is in this release, verify its affected row
  counts and review its cleanup alongside the weekly changes.
- Rehearse the migration order against a disposable UTF8 PostgreSQL
  instance. Run the isolated suites and the PostgreSQL concurrency check.
  Save evidence for the release commit. [Database test commands](../supabase/README.md)
- Record DB-22 browser results and confirm the rollout together. Cover
  owner setup, opening time, duplicate prevention, the closed period,
  history, and the existing ad hoc form.

## Rollout and smoke check

1. Apply the reviewed database migrations in filename order to the agreed
   project. Confirm the migration history. Check that an existing group
   without a schedule still shows ad hoc history and accepts a new ad hoc
   answer from a test member.
2. Release the UI once the database checks pass. Record the Pages deploy
   commit. With owner and member test accounts, verify the schedule and the
   published group's current period. Post one weekly answer in a test group
   and verify its saved week and question in history.
3. If the browser smoke check fails, pause the UI rollout and keep the
   existing ad hoc flow available while investigating. Keep saved rows and
   use a reviewed forward fix if the schema needs a correction.

## Rehearsal so far

The weekly database stack passed lint, the configured build, the ten SQL
access suites, and concurrent transaction tests on local PostgreSQL 18.6.
A disposable checkout combining the stack with the pending name migration
also passed the SQL suites, both existing-data upgrade tests, and the
native race tests. The concurrency fixture writes an ad hoc check-in before
the weekly migrations and verifies the row survives.

DB-22 browser acceptance and the hosted rollout are pending. [Parallel backlog](parallel-backlog.md)
