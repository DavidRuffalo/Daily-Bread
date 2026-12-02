# Final submission

This branch brings the redesigned Daily Bread app, the demo fixes, group
management, and weekly check-ins into one review and release. The original
prototype source and mockups remain the design reference. [Prototype guide](prototypes.md)

## Included flows

- Email sign-in, account setup, password recovery, profile editing, and
  returning to a protected group after sign-in.
- Group creation, invite links, member roster, owner rename, and leaving
  a group while keeping its earlier posts in group history.
- One-off check-ins and group questions. Owners can also configure a weekly
  schedule in the group's time zone. The API and UI show the current week,
  record one answer per member, and retain its original question and period
  in history.

## Run and verify

Use the app setup in the [README](../README.md#run-locally).
The [browser smoke command](../browser-tests/README.md) exercises these
flows with sample accounts and responses. The
[SQL setup](../supabase/README.md#run-the-sql-access-suites-locally) covers
clean installation, existing-data upgrades, and the local concurrency check.

For an existing hosted project, apply all reviewed migrations in filename
order before deploying the combined app. Use credentials for the intended
project and confirm the hosted migration versions. The
[weekly rollout checklist](weekly-check-in-rollout.md) covers the checks
with owner and member accounts on the published site.

A new weekly schedule begins on the next Monday in the selected group
time zone. For a presentation with a new group, show schedule setup and
the first opening date. Use the browser fixture check to exercise a week
that is already open.
