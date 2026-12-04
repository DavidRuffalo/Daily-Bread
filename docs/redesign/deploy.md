# Moving the redesign to the live site

**Order matters: database first, then merge.** Merging to `main` deploys the new frontend, which fails against the old database. The old frontend keeps working after the database upgrade.

- Live site: <https://davidruffalo.github.io/Daily-Bread/>, built against Supabase project `ozbrlldzchfxqohjrayg`.
- Changing that project needs explicit approval.
- Until this is done, don't merge other pull requests or apply other migrations.

## 1. Write the SQL files

From an up-to-date `redesign/backend-foundation` checkout:

```sh
npm run hosted:sql
```

This writes four files to `supabase/.temp/hosted/` (ignored by Git) and connects to nothing.

## 2. Upgrade the database

Run each file by pasting it into the project's [SQL editor](https://supabase.com/dashboard/project/ozbrlldzchfxqohjrayg/sql/new).

Inspected on 2026-12-03: the migration history records only 5 migrations (through `20261118000000`), but a comparison of the project's objects with the repository matched all 13 earlier migrations exactly, with nothing extra. The other 8 had been run by hand.

1. **`1-inspect.sql`** (read only). Continue only if `migrations` still lists those 5, `groups_without_exactly_one_owner` is `0`, and `redesign_names_taken` is `null`.
2. Optional: back up the data first ([TD-01 §10.3](technical-designs/TD-01-backend-and-data-model.md)).
3. **`2-upgrade.sql`**. In one transaction, records the 8 hand-run migrations, then applies and records the 8 redesign ones. It refuses to run if the history differs from the inspection or a hand-run object is missing.
4. Run `1-inspect.sql` again: 21 migrations.

## 3. Add the demo data

1. In **Authentication → Users → Add user**, create these five with **Auto Confirm** checked. Choose one strong password for all, and keep it out of the repository.
   - `avery@demo.example.com`
   - `blake@demo.example.com`
   - `casey@demo.example.com`
   - `devon@demo.example.com`
   - `emery@demo.example.com`
2. Run **`3-demo-data.sql`** the same day you generated it. Dates are relative to that day, in the time zone of the machine that generated it.

Only the demo accounts see the example groups.

## 4. Release the frontend

1. Open a pull request from [`redesign/backend-foundation` into `main`](https://github.com/DavidRuffalo/Daily-Bread/compare/main...redesign/backend-foundation) and wait for its checks.
2. Merge it. GitHub Pages deploys within a few minutes.
3. On the live site, sign in as Avery and open a few groups. Confirm an existing real account still sees its groups.

## Recording day

Demo actions work once, and "today" moves on. To start fresh:

1. Run `remove-demo-data.sql`. It deletes every group a demo account owns, including ones made while practicing. Accounts and other groups stay.
2. Run `npm run hosted:sql`, then the new `3-demo-data.sql`.

Then follow the [demo guide](demo.md), using the live site in place of the local address.

## Open pull requests

As of 2026-12-03, #50–#52, #61, #62, #64, #66 and #67 were built on the earlier frontend and conflict with the redesign. None is included. Some add database migrations dated before the redesign's, so they need rework and new dates before they could follow it. #60 (backlog document) does not conflict.

## What was rehearsed

On a local database set up like the inspected project (13 earlier migrations, 5 recorded) with sample legacy data, with the files run through `psql`: inspect, upgrade, refusal of a second upgrade, demo data, the demo walkthrough, and removal. Only the read-only queries had been run on the hosted project when this was written.
