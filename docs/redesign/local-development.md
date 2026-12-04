# Local database development

The commands in this guide run on your own machine and never touch the hosted Supabase project.

## Which Supabase am I using?

| Command | App address | Supabase | Marked by |
|---|---|---|---|
| `npm run dev` | `http://localhost:5173/Daily-Bread/` | Whatever `.env.local` names, normally **hosted** | `Supabase: HOSTED (…)` in the terminal |
| `npm run dev:local` | `http://localhost:5180/Daily-Bread/` | The **local** stack, always | `[Local]` in the tab title and a **Local database** badge |

`dev:local` takes the address and key from the running stack, so it needs no `.env` file and cannot fall back to hosted. If the stack is stopped it refuses to start, and if the stack stops later the app shows request errors. Both servers can run at once.

If you made a `.env.development.local` from an earlier version of this guide, delete it. It redirects plain `npm run dev`.

## Requirements

- Node.js 24 (what CI uses; 22 also works) and npm.
- Docker Desktop, running. On Windows with WSL, enable **Settings → Resources → WSL integration** for your distro. Give it a minute after a restart before `docker info` succeeds.

Install the test tools once, from the repository root. On Windows PowerShell, write `npm.cmd`.

```sh
npm ci
npm ci --prefix supabase/tests
npm ci --prefix browser-tests
npm exec --prefix browser-tests -- playwright-core install chromium
```

## Demo groups

With the stack running:

```sh
npm run seed:demo
```

It creates five accounts (`avery@`, `blake@`, `casey@`, `devon@`, `emery@demo.example.com`) with one shared password, printed and saved to `supabase/.temp/demo-accounts.txt` (ignored by Git; set `DEMO_PASSWORD` to choose it). Avery sees every group but one:

| Group | Shows |
|---|---|
| Focus Accountability | Daily, one tap, all five check-in widgets, a pinned discussion, older posts |
| 1% Better | Daily guided question and a daily goal; Avery is a member |
| Study Accountability | Selected weekdays (the seeding day is a rest day) and weekly study hours, each and together |
| Sunday Table | Weekly, with a change to a guided question starting next week |
| Just a name | A new group with default settings and an empty community; sign in as Emery |
| Reading Campaign | No check-in widgets; a completed campaign in the community |
| Iron Pumpers | Adding up: weekly workouts with personal targets, a measurement, a sprint on the same records, and personal goals |
| Seek First | Checking off: daily reading (each and together), a weekly target, and a required response |
| Creek Keepers | Together only: a weekly total and two challenges, one nearly reached |
| Savings Circle | Measuring: values rising and falling, personal goals, and an archived goal; Avery is a member |

To put the same groups on the hosted project, see [deploy.md](deploy.md). Dates are relative to the day you seed, so seed again for "today" states. Seeding refuses to run twice; reset first (this erases local data).

## Tests

| Command (from the repository root) | Needs Docker | What it checks |
|---|---|---|
| `npm run test:unit` | no | Frontend logic, and the fixtures against the TypeScript types. CI runs this. |
| `npm test --prefix supabase/tests` | no | All migrations in an in-memory database, every SQL suite, the upgrade fixtures, frontend/backend parity, every scenario group round-tripped through the editors, and fixture drift. CI runs this. |
| `npm run fixtures --prefix supabase/tests` | no | Regenerates `browser-tests/fixtures/` after a deliberate change to what the database returns. |
| `npm run test:concurrency:docker --prefix supabase/tests` | yes | Lock and race tests on native PostgreSQL 17. Creates a throwaway container and removes it. |
| `npm run test:local-db --prefix supabase/tests` | local stack | The SQL suites with Supabase's real roles and default grants. Needs an empty database. |
| `npm run test:api --prefix supabase/tests` | local stack | Sign-up and the new RPCs through the local Auth and REST APIs. |
| `npm run test:local --prefix browser-tests` | local stack | The app in a real browser with nothing mocked, including reloads and new sessions. |

## The local Supabase stack

[`supabase/config.jsonc`](../../supabase/config.jsonc) configures it, and [`scripts/local-stack.mjs`](../../scripts/local-stack.mjs) runs it with a pinned Supabase CLI, so there is nothing to install globally. The first start downloads several Docker images.

| Task | Command |
|---|---|
| Start (applies all migrations to a new database) | `npm run db:start --prefix supabase/tests` |
| Show URLs and keys | `npm run db:status --prefix supabase/tests` |
| Apply new migration files, keeping local data | `npm run db:migrate --prefix supabase/tests` |
| Reset: **erase local data** and re-apply every migration | `npm run db:reset --prefix supabase/tests` |
| Stop (local data is kept for the next start) | `npm run db:stop --prefix supabase/tests` |

| Service | Address |
|---|---|
| API | `http://127.0.0.1:54321` |
| Database | `127.0.0.1:54322` |
| Studio (browse tables, run SQL) | `http://127.0.0.1:54323` |
| Captured email | `http://127.0.0.1:54324` |

A full check from a clean database:

```sh
npm run db:start --prefix supabase/tests
npm run db:reset --prefix supabase/tests
npm run test:local-db --prefix supabase/tests
npm run test:api --prefix supabase/tests
npm run test:local --prefix browser-tests
```

### Network exposure

The stack uses well-known local credentials, so `db:start` and `db:reset` put it on a Docker network (`daily-bread-loopback`) that publishes ports on `127.0.0.1` only, then fail if any container is published more widely. Use these npm scripts: a bare `supabase start` listens on all network interfaces. Stop the stack when you are not using it.

## Safeguards

- The `db:*` scripts accept no extra arguments, and `db:reset` and `db:migrate` pass `--local`.
- `test:api`, `test:local` and `dev:local` take their target from the running stack and refuse any address that is not this machine.
- `test:concurrency:docker` creates its own database. `test:concurrency` refuses any host except `127.0.0.1`.
- `test:local-db` only runs `psql` inside the `supabase_db_daily-bread` container.
- Do not run the Supabase CLI by hand with `link`, `--linked` or `--remote`. Hosted changes need explicit approval; see [TD-01 §10](technical-designs/TD-01-backend-and-data-model.md).
- Local accounts are separate from hosted ones, and sign-up needs no email confirmation. Never commit keys; `*.local` files are ignored by Git.
