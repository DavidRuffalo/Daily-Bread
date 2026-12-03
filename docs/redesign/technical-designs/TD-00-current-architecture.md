# TD-00 — Current architecture audit

**Status:** Approved 2026-12-03. A snapshot taken before implementation: it describes `main` at `89e2904`, not later work. For current status see TD-01 and TD-02.
**Repository:** `main` at `89e2904` ("Integrate the final Daily Bread submission (#49)"), equal to `origin/main` as last fetched 2026-12-02 17:42 CST.
**Inputs:** `00`, `07` (frozen), `08` read in full; `01`, `02`, `04` read; `03`, `05`, `06` not needed for this audit.
**Evidence labels:** **Observed** = read in the repository. **Inferred** = reasoned from observed code. **Unknown** = not knowable from the repository.

## 0. Spec provenance (resolve first)

The UX documents are not at `docs/redesign/ux/`. They sit untracked in `docs/Daily Bread Design Documents/`, and that folder has **no `04` and no `07`**.

Three versions of `07` were found outside the repo, in the Windows Downloads folder:

| Copy | Size | Status line | Use |
|---|---|---|---|
| `07-…composition.md` | 28 KB | "handoff candidate; review §9" | Superseded |
| `07-…composition (1).md` | 32 KB | "bundles 1–2 approved; 3–4 remain" | Superseded |
| `daily-bread-claude-handoff.zip` → `07-…composition.md` (md5 `161dc74f…`) | 42 KB | "**APPROVED — frozen 2026-12-03**", 27 scenarios | **Used for this audit** |

The zip copy is the only one consistent with `08`: 27 scenarios, a stored creator time zone, and resolved bundles 3–4. The zip's `00`–`03`, `05`, `06` and `08` match the repo folder byte for byte. The zip also contains `04`.

The two older `07` copies contradict the frozen one on time zones and on approval status. A later session that picks one of them up would design against stale rules. See decision **H1**.

## 1. Summary

- **Stack (Observed).** The app is a Vite 8 + React 19 + MUI 9 + react-router 8 SPA. It is deployed to GitHub Pages from `main` and talks directly to a hosted Supabase project with the publishable key. There is no server, edge function, or service-role code.
- **Backend pattern (Observed).** The backend is strong and worth keeping. All writes go through `security definer` RPCs with `search_path = ''`, an explicit `auth.uid()` membership or owner check, and client-supplied request UUIDs for idempotent retries. Concurrency control uses row locks (`for share` / `for no key update` on the group row) and optimistic revisions (`PT409`). Snapshots preserve history (`check_ins.prompt`, `author_name`, `weekly_*`). RLS is read-only for `authenticated`, with no direct table writes.
- **Time engine (Observed).** A named-zone, Monday-start period function (`private.weekly_check_in_window`) already exists, with DST tests for America/Chicago that pass in PGlite. It is the seed of the 07 period engine.
- **Gaps (Observed).** Goals, activity, campaigns, widgets, streaks, posts, replies, reactions, pins, group identity media, check-in modes, and daily or selected-weekday schedules do not exist. About 80% of 07's data model is new.
- **Main conflicts with 07.** The check-in model conflicts with 07 in five ways (§6). Check-ins require text and status. There are two parallel mechanisms (ad hoc and optional weekly). The time zone is a visible owner setting that only weekly groups have. "Today" and "this week" are computed in the browser's zone. **Leaving a group hard-deletes the membership row**, so there is no membership history for 07 §5 transitions.
- **Unknown deployed state.** It is unknown which migrations are applied to hosted Supabase. The evidence conflicts (§8). There is one hosted project and no staging, and no backup has been verified.
- **Tests (Observed).** There are 13 PGlite SQL access suites, 2 upgrade tests, a native-Postgres concurrency test, and a Playwright smoke test with fixture responses. There is no frontend unit test runner. None of these were run in this session, because running them would require installing dependencies under `supabase/tests`.

## 2. Stack, environments and workflow

| Area | Evidence |
|---|---|
| App | `package.json`: React 19.2, MUI 9.5 + icons, `@supabase/supabase-js` 2.118, `react-router` 8.5, TypeScript 6, ESLint 10. No state library, chart library, or animation library. |
| Entry/routing | `src/main.tsx` (`BrowserRouter` with `BASE_URL`), `src/App.tsx` routes. |
| Supabase client | `src/lib/supabase.ts`: untyped client; types are hand-written per feature (`src/lib/checkIns.ts`, `src/lib/weeklyCheckIns.ts`, `src/context/GroupsContext.ts`). No generated `database.types.ts`. |
| Config | `.env.example` names only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (values not read). `.env.local` exists and is gitignored. |
| Migrations | `supabase/migrations/*.sql`: 13 files, timestamp order, each wrapped in `begin/commit`. No `supabase/config.toml` and no seed file. |
| CI | `.github/workflows/pr-checks.yml`: lint + build, SQL suites (`npm test --prefix supabase/tests`), browser smoke. `deploy-pages.yml`: deploys `main` to Pages using repo Actions variables. |
| Hosted DB | Per `supabase/README.md`, there is one hosted project, `daily-bread`, used for development checks, live browser checks and the demo (Inferred: no staging project is referenced anywhere). Migrations are applied manually with `supabase migration up --remote`. |
| Team process | `docs/git-workflow.md`, `docs/parallel-backlog.md`: stacked PRs, one teammate reviews the other. All remote branches' migrations are already on `main`, so no teammate branch carries pending schema (Observed: compared migration lists across all remote branches). |

## 3. Frontend structure and routes

| Route | Component | Notes |
|---|---|---|
| `/sign-in`, `/create-account`, `/forgot-password` | `LoginForm`, `SignupForm`, `ForgotPasswordForm` in `CenteredLayout` | Out of scope for 07. |
| `/` | `GroupsDashboard` → `GroupCard`, inline `CreateGroupForm` | Group creation is an inline, name-only form. Tiles show "checked in today" and "N check-ins this week" from `useGroupActivity`. |
| `/groups/:groupId` | `GroupPage` → `GroupLoader` → `GroupDashboard` | A three-area grid (`checkin` / `feed` / `settings`). Owner settings sit inline on the participation page. |
| `/account` | `AccountPage` → `ProfileForm` | Display name only. |
| (overlay) | `PendingInvite` → `JoinGroupInvite` | An invite hash appears over any page. |

Shared shell: `src/components/layout/` (`AppLayout`, `TopBar`, `NavDrawer`, `AccountMenu`, `ContentCard`, `PageHeading`, `Placeholder`, `Logo`). The theme is a placeholder (`src/theme.ts`: brown/green, system font). The group list is shared through `GroupsProvider` / `useGroups` (`id, name, created_by, created_at`).

**Group page today** (`src/pages/GroupPage.tsx`):
- `CheckInForm` handles the ad hoc check-in: status select + required note → `submit_check_in`.
- `WeeklyCheckIn` shows the weekly status, a weekly `CheckInForm` → `submit_weekly_check_in`, and owner schedule controls with a free-text IANA zone field.
- `CheckInFeed` shows the latest 20 rows from `group_check_in_history`, falling back to `check_ins`.
- `GroupMemberRoster` uses `list_group_members`.
- Owner settings card: `GroupNameEditor` (`rename_group`), `QuestionEditor` (`set_check_in_prompt`), `GroupInviteControls`.
- `LeaveGroupControl` is shown to members only.
- Ownership in the UI is `group.created_by === userId`. The database uses `group_members.role = 'owner'`. These are equivalent today because there is no ownership transfer, but they are two sources of truth.

## 4. Schema, access and RPCs (from migrations)

### Tables

| Table | Key columns | RLS read | Direct writes |
|---|---|---|---|
| `profiles` | `id` → `auth.users`, `display_name` (nullable, trimmed 1–80) | own row | `update(display_name)` own row only |
| `groups` | `id`, `name` (trimmed 1–80), `created_by`, `created_at`, `check_in_prompt` (NOT NULL, default "Share how you are doing with your goals.") | members of the group | none |
| `group_members` | PK `(group_id, user_id)`, `role in (owner, member)`, `joined_at`; unique partial index allows one owner | **own row only** | none |
| `group_invites` | `group_id` PK, `token_hash`, `expires_at` | none | none |
| `check_ins` | `id`, `group_id`, `user_id`, `author_name` (snapshot), `status in (on_track, needs_support)` NOT NULL, `note` NOT NULL 1–1000, `prompt` snapshot, `created_at`, `weekly_opens_at/closes_at/time_zone` (all-or-none); unique `(group_id, user_id, weekly_opens_at)` where weekly | current members of the group | none |
| `group_weekly_check_in_schedules` | `group_id` PK, `time_zone`, `revision`, `starts_at`, `pauses_at` | none (read via RPC) | none |
| view `group_check_in_history` | `security_invoker`; check-in columns + `weekly_period` jsonb | inherits `check_ins` RLS | — |

### RPCs (all `security definer`, `search_path=''`, EXECUTE granted to `authenticated` only)

| RPC | Authority | Notes worth reusing |
|---|---|---|
| `create_group(name, id)` | any signed-in user | Inserts the group and the owner membership atomically; idempotent by client UUID. |
| `rename_group(id, new, expected)` | owner | Optimistic check against the expected name → `PT409`. |
| `set_check_in_prompt(id, prompt)` | owner | Existing answers keep their snapshot prompt. |
| `create/revoke_group_invite`, `preview_group_invite`, `join_group_by_invite` | owner / token holder | Stores the token hash; locks and rechecks the invite on join. `on conflict do nothing` keeps the existing role. |
| `list_group_members(id)` | member | Returns `display_name, role, is_you`, but no `user_id` or `joined_at`. |
| `leave_group(id, expected_joined_at)` | non-owner member | **Deletes** the `group_members` row. Existing check-ins remain, but the leaver can no longer read them. |
| `submit_check_in(…, expected_prompt)` | member | Ad hoc, unlimited per period; snapshots author and prompt; rejects a stale prompt with `P0002`. |
| `get_weekly_check_in(id)` / `set_weekly_check_in_schedule(id, action, rev, tz)` | member / owner | States `unscheduled/scheduled/open/submitted/paused`. Actions are enable/pause/resume/change zone. Each start is deferred to the **next Monday**. |
| `submit_weekly_check_in(…)` | member | Server resolves the period at `clock_timestamp()`; one answer per member per week (unique index); deterministic retry and conflict codes. |
| `private.weekly_check_in_window(at, zone)` | internal | Named-zone Monday window with a guard for DST-ambiguous midnights. |

The `private` schema already exists (`private.trim_name`, period helpers). Revoking all `private` functions from API roles is an established convention.

## 5. Current flow traces

| Flow | Reads | Writes | Observations |
|---|---|---|---|
| Group creation | — | `create_group` | Name only. There is no description, icon, banner, time zone, schedule, mode, goals or widgets. The flow runs inline on My groups. |
| Membership | `group_members` own row (RLS); `list_group_members` | `join_group_by_invite`, `leave_group` | `joined_at` reflects the latest join only. Leave deletes the row, and re-joining creates a new `joined_at`. No history of past membership survives. |
| Ownership | UI: `groups.created_by`; DB: `group_members.role` | — | Single owner, no transfer. Deleting an account cascades to the groups that account created. |
| Group page | `groups` (id, name, created_by, check_in_prompt), `group_check_in_history`, `get_weekly_check_in`, `list_group_members` | see RPCs | Fixed layout; check-in and settings share the page. |
| Settings | — | `rename_group`, `set_check_in_prompt`, `set_weekly_check_in_schedule`, invites | Inline owner card, with no separate management route. |
| Check-ins | `group_check_in_history` (latest 20) | `submit_check_in`, `submit_weekly_check_in` | Every check-in is a written post with a status. Weekly answers are capped at one per week, ad hoc answers are unlimited. |
| Activity summary | `check_ins` (`created_at >= browser-local Monday`) | — | Computed **client-side in the browser's time zone** (`src/hooks/useGroupActivity.ts`, `src/lib/relativeTime.ts`). |
| Goals | — | — | **No evidence of any goal code or schema.** |
| Community | `check_ins` feed only | — | There are no posts, replies, reactions or pins. The check-in feed *is* the community feed. |

## 6. Concrete conflicts with 07

| # | Current behavior (Observed) | 07 requirement | Impact |
|---|---|---|---|
| C1 | `check_ins.note` and `status` are NOT NULL (note 1–1000 characters) | Quick check-in is a textless action (§3); guided requires only the answer | The textless check-in cannot be stored in the current table without a constraint or model change. |
| C2 | Every group has a persistent `check_in_prompt` (default text) | "No … optional persistent check-in prompt"; a question exists only in guided mode (§2) | Legacy groups need a mode mapping (H4). |
| C3 | Ad hoc check-ins (unlimited) coexist with an optional weekly schedule | One check-in schedule per group (daily, weekly or selected weekdays), one credit per member per expected period (§3) | The two mechanisms must merge into one schedule plus a credit model. |
| C4 | Weekly schedule: visible free-text zone field, pause/resume, zone changeable while paused, first period starts next Monday | Creator zone captured at creation, **no visible time-zone setting**, no pause concept; a weekly goal created midweek has an immediate partial first period (§5) | The schedule UI and RPC semantics are replaced, not extended. |
| C5 | Only weekly-scheduled groups have a zone | All group periods, goals, deadlines, streaks and pins use the group zone (§2) | Legacy groups need a zone backfill (H3). |
| C6 | "Checked in today" and "this week" are computed in the browser's zone (`useGroupActivity`, `GroupCard`) | Every viewer sees the same group-local period (§5, scenario "America/Chicago, member elsewhere") | Period math must move server-side. |
| C7 | `leave_group` deletes the membership row; re-join overwrites `joined_at` | Joiners enter the expected population next period; leavers drop out of the open period's numerator and denominator; closed periods are never recomputed (§5 transitions) | A membership interval history is required. **Past departures are already unrecoverable.** |
| C8 | Members can read only their own `group_members` row; `list_group_members` exposes no ids or dates | Current participation, members meeting targets, contribution breakdown (§6) | New member-scoped aggregate reads (definer RPCs) are required. This is a gap, not a flaw. |
| C9 | The group page mixes participation and owner settings | Identical participation page for owners and members; owner configuration separate; dedicated creation and management experiences (§1, §7; `01`) | New routes and editor components are needed. |
| C10 | `check_ins.status` (`on_track` / `needs_support`) | Not in the 07 inventory | Legacy display only, unless approved otherwise (H6). |
| C11 | `profiles` has no avatar; `groups` has no description, icon or banner; no Storage usage | Icon library, responsive banner, member avatars (§2, §6) | Schema additions are needed, plus an asset decision (H10). |

## 7. 07 requirement families → current support

| 07 family | Support | Reuse / gap |
|---|---|---|
| Group identity: name, description, icon, banner (§2) | Partial | Reuse `groups.name` and `rename_group`'s optimistic pattern. Add description, icon key and banner key/crop. |
| Creator time zone captured at creation (§2) | Gap | `pg_timezone_names` validation already exists. Capture `Intl…timeZone` at creation and fall back server-side. |
| Check-in schedule: daily / weekly / selected weekdays (§2, §5) | Partial (weekly only) | Generalize `private.weekly_check_in_window`. |
| Quick / guided mode, required question (§2–3) | Partial | `prompt` snapshot on the answer and `expected_prompt` staleness check are reusable for guided. |
| Credit from check-in, goal activity, posts and replies; one per period; not from reactions or system posts (§3) | Gap | Unique-per-period pattern exists (`check_ins_one_per_week`). |
| Goal editor: Complete / Add / Update × daily / weekly / 30-day / one-time, deadline, unit, target, direction, baseline (§2, §4) | **None** | All new. |
| Individual / personalized / collective / Both; personal goals and permission (§4) | **None** | All new. |
| Campaigns, linked and independent; one celebration (§4) | **None** | All new. A unique key per campaign gives one celebration. |
| Goal responses: none / optional / required (§4) | **None** | Snapshot-the-prompt pattern can be reused. |
| Period engine incl. 30-day anchor, exclusive date deadlines, DST (§5) | Partial | Weekly window + DST tests in `supabase/tests/weekly_check_in_periods_access.sql`. |
| Streaks, thresholds, pending vs closed, neutral zero-eligible periods (§5) | **None** | DB-33 (progress calculation) was never built. |
| Membership transitions, versioned expectations (§5) | Gap (C7) | Precedent: `prompt` snapshot preserves the historical meaning. |
| Widget compatibility, defaults, selections (§6) | **None** | All new. |
| Deterministic regions, featured goal, goal order (§7) | Partial | The `GroupPage` grid and skeleton/error states give a starting point. |
| Creation vs management editors, live preview, no writes from preview (§2, 08 §5) | Gap | Reuse the form, error and retry conventions (`CreateGroupForm`, `QuestionEditor`). |
| Community: posts, replies, reactions, daily pin expiring at group-local midnight, written check-in → one post, campaign celebration (§7) | Gap | The feed UI and `author_name` snapshot are reusable. |
| Authorization: owner / member / nonmember / leaver (08 §4) | Strong | Extend the definer-RPC + RLS-read pattern. Do not add direct table writes. |
| Idempotency, retries, concurrency (08 §4) | Strong | Request UUIDs, `PT409` details, group-row locks, concurrency harness. |
| Visual direction: icons, banners, growth animation, reduced motion (§7) | Minimal | `@mui/icons-material` can supply an icon library. No chart or animation tooling exists. |

## 8. Deployed state: unknowns and a safe verification procedure

- **Applied migrations: Unknown.** `supabase/README.md` records hosted application only through `20261118000000_add_check_in_prompts`. `docs/weekly-check-in-rollout.md` says "the hosted rollout [is] pending". The untracked `docs/submission-plan.md` says "the hosted database has all migrations applied". None of these is verifiable from the repo.
- **Data volume and content: Unknown.** The README records 3 accounts on Nov 10. The current count of groups, check-ins and schedules (including paused schedules) is unknown, so the legacy-mapping cost cannot be sized.
- **Backups: Unknown.** No backup or PITR is documented. Do not assume one exists (08 §4).
- **Proposed read-only check (needs explicit approval and a named project):** `supabase migration list` against the agreed project, plus one read-only SQL query that returns row counts per table and counts of groups with a custom `check_in_prompt`, weekly schedules by state, and distinct schedule zones. The query would return no personal data or row contents. Results go into TD-01. Backup procedure before any hosted change: `supabase db dump` (schema + data) to a local untracked file, verified by restoring it into a disposable local Postgres.

## 9. Migration risks

| Risk | Severity | Mitigation direction (detailed in TD-01) |
|---|---|---|
| One hosted DB serves development, live checks and the demo; no verified backup | High | Rehearse locally (PGlite + disposable Postgres). Make a verified dump before hosted application. Apply to hosted only with separate approval. |
| Irreversible data changes (dropping `check_in_prompt`, the weekly table, NOT NULL relaxations, backfills) | High | Additive, forward-only migrations. Keep legacy columns and tables until after the demo, with no destructive drops in this redesign. Backfills are idempotent and verified by count. |
| Pages deploys `main` automatically, so an old UI may run against the new DB and vice versa | Medium | Existing precedent: keep old RPC signatures working (e.g., `submit_check_in` 4-arg). Order the rollout as migrate → verify → merge UI. |
| Lost membership history (C7) | Medium | Accept that it is unrecoverable. Group streak evaluation starts at the new configuration's activation, which avoids fabricating history (H5). |
| Legacy semantics (prompt, status, ad hoc, paused weekly) don't map 1:1 | Medium | Explicit mapping table, approved by humans (H4–H6). |
| Compute-on-read cost | Low | Demo scale is tiny. Prefer deterministic SQL evaluation from immutable facts + versioned expectations over caches. |
| PGlite vs hosted Postgres differences | Low–Med | Named-zone DST already passes in PGlite. Locking/concurrency still needs native Postgres (`run-concurrency.mjs`). |
| New dependencies cause lockfile churn (local Node 22 vs CI Node 24) | Low | Add dependencies in one approved PR, regenerating the lockfile under Node 24. |

## 10. Test and verification baseline

- **SQL (Observed):** `supabase/tests/run.mjs` applies all migrations in PGlite, runs 13 `*_access.sql` suites with a rollback check, and runs 2 upgrade fixtures (`tests/upgrade/*_before/after.sql`). `run-concurrency.mjs` needs `DAILY_BREAD_TEST_DATABASE_URL` pointing at a disposable 127.0.0.1 Postgres. The new schema, period engine, evaluation and access matrix fit this harness directly. The rollback check's table list must be extended.
- **Browser (Observed):** `browser-tests/smoke.mjs` uses Playwright with all Supabase responses mocked by `context.route`. It is good for UI states, but it does **not** exercise real persistence. 08 §7 asks for real persistence and reload checks, which need a local Supabase stack or manual hosted checks.
- **Frontend unit tests:** none. If widget compatibility and editor validation live in TypeScript, they would need a test runner (vitest), which is a new dependency (H9). The alternative is authoritative validation in SQL, tested in PGlite, with the client mirroring it.
- **Not run in this session:** lint, build, SQL suites and browser smoke. Running them would require installing dependencies, which 08 §2 does not allow.

## 11. Proposed architecture direction (to validate in TD-01/TD-02)

Keep one architecture: **Supabase Postgres as the single authority, reached only through definer RPCs and RLS-guarded reads, with a thin React client.** Add no new services, ORM, or state library.

1. **Configuration:** group columns for identity, time zone, schedule and mode. Goal and campaign rows are configured through RPCs. Recurring expectations (schedule, mode, threshold, targets) are **versioned by effective period** so closed periods keep their original expectations. Widget selections are presentation-only and unversioned; they are validated by a SQL compatibility function.
2. **Facts:** append-only activity events (check-in, goal Complete/Add/Update/incomplete with optional response, post, reply, reaction). Each has a client request UUID and server time. The membership interval history replaces delete-only membership; `group_members` stays the current-access table that RLS relies on.
3. **Period engine:** `private` SQL functions generalizing `weekly_check_in_window`. They return a stable period identity (local start date + window instants) for daily, weekly, selected weekdays, 30-day cycles anchored at activation, and one-time windows in the group zone.
4. **Derived results:** credit (one per member per expected period, enforced by a unique key), goal attainment, streaks, thresholds and collective milestones. These are computed in SQL from facts, versions and membership intervals, and returned as jsonb view models like `get_weekly_check_in`. Linked campaigns read the source goal's events within their window, which avoids duplicate entry. Exactly-once side effects (written check-in → post, campaign → celebration) are enforced by unique constraints inside the same transaction.
5. **Client:** a single declarative widget/region registry renders from the server view model. The creation and management editors share one config model and a client-side validator that mirrors the server. Previews run the same render path against labeled sample data and never call write RPCs.

## 12. Technical design documents: dependency outline

```text
TD-00 (this) ──► TD-01 backend & data model ◄──► TD-02 progress engine   [backend approval gate]
                         │ contracts: tables, RPC signatures, view-model JSON, access matrix
                         ▼
                 TD-03 config editor ◄──► TD-04 composition & widgets ◄──► TD-05 community
                         └──────────────┬───────────────┘
                                        ▼
                                 TD-06 roadmap + 27-scenario traceability
```

| Doc | Depends on | Produces (contract for others) |
|---|---|---|
| TD-01 | TD-00, H1–H8 | Tables, constraints, versioning, membership history, RLS/RPC access matrix, legacy mapping, migration files (proposed), rollback/forward recovery |
| TD-02 | TD-01 (co-designed) | Period identity function, credit rules, evaluation/streak algorithms, read view-model shapes, write idempotency, SQL test plan |
| TD-03 | TD-01/02 contracts | Config schema (TS), validation parity, editor states, routes (`/groups/new`, `/groups/:id/manage`, proposed), preview mechanism |
| TD-04 | TD-02 view models, TD-03 config | Widget registry and compatibility, defaults, region rules, responsive layout, visual exploration (growth animation, icons, banners, reduced motion) |
| TD-05 | TD-01 facts, TD-02 credit | Posts/replies/reactions/pins, written check-in → one post, celebrations, community placement |
| TD-06 | all | Ordered vertical increments, migration and test gates, demo fixtures, traceability matrix |

Possible consolidation: TD-03 and TD-04 share one config and registry model and could be one document. TD-05 is small enough to sit inside TD-01/02 for data and inside TD-04 for UI. Keeping them separate is fine if both teammates prefer smaller reviews.

## 13. Decisions requiring human approval

**Resolved 2026-12-03:**
- H1, H3, H4, H5 and H6 were approved as recommended.
- H2: the redesign deadline is unconfirmed, and scope is not reduced.
- H11: prepare the procedure only; it is in TD-01 §10.2.
- H7 and H8: proposed in TD-01/TD-02.
- H9 and H10: deferred to TD-03/04; the backend impact is in TD-01 §14.

| ID | Decision | Recommendation |
|---|---|---|
| H1 | Canonical spec location and version | Move `00`–`08` into `docs/redesign/ux/`, using the **zip's** frozen `07` (md5 `161dc74f…`) and `04`. Delete or ignore the two stale `07` copies in Downloads. Commit them so both teammates share one reference. |
| H2 | Schedule vs. deadline | Project memory records the course due date as **2026-12-03 (today)**. Confirm the real deadline for this redesign; it determines how TD-06 sequences increments. Scope is not reduced without approval. |
| H3 | Time-zone backfill for legacy groups (C5) | A group with a weekly schedule uses that schedule's zone. Others get one team-approved zone (fixtures suggest `America/Chicago`; please confirm). |
| H4 | Legacy check-in configuration (C2–C4) | Custom prompt → guided with that question. Default prompt → quick. Weekly schedule (open or scheduled) → weekly. Unscheduled or paused → daily (07 default). Alternative, needing explicit approval: treat hosted data as demo-only and recreate it, though preservation remains the default. |
| H5 | Legacy history | Old check-ins stay visible as attributed historical community posts with their question. No expected periods, credits or streaks are generated before the new configuration's activation time. No fabricated history. |
| H6 | Legacy `status` (`on_track` / `needs_support`) (C10) | Keep it on legacy posts for display. New check-ins do not collect it, because it is absent from 07. |
| H7 | Check-in schedule or mode change mid-period (not covered by 07 §5 transitions) | Treat it like a threshold or target change: the open period keeps its expectation, and the new schedule or mode starts at the next boundary of the new schedule. |
| H8 | 07 §9 delegated items needing a product-visible answer | Proposals for personal-goal permission revocation, source-goal edit/archive during a sprint, and activity correction (append-only void/correct) come in TD-01/02 for approval, not here. |
| H9 | New dependencies | Possibly a chart library (measurement history) and vitest. Recommendation: hand-rolled SVG for the few charts, and SQL-authoritative validation tested in PGlite, which means no new dependencies. Revisit in TD-04 if the visual work needs more. |
| H10 | Banner and icon assets | Recommend a curated, bundled banner and icon set with a responsive `object-position` crop rather than Supabase Storage uploads. This avoids new storage buckets, policies and moderation work. The mechanism is delegated (D) in 07, but it is user-visible, so it is flagged here. |
| H11 | Hosted read-only inspection and environments | Approve the §8 read-only check against the named project, or state that hosted parity can stay Unknown until rollout. All rehearsals run locally first. |

## 14. Recommended next increment

1. Resolve **H1–H5** and **H11**. These change the TD-01 migration and backfill design. H6–H10 can be answered during TD-01/02 review.
2. Then produce **TD-01 + TD-02 together** (08 §4) as one backend contract. Scope it to the full 07 data model, with the foundation slice (group zone, schedule and mode, period engine, credit, membership history, legacy mapping, access matrix) specified to migration level. Specify goals, campaigns and community at the table, constraint and RPC-contract level. No implementation until both teammates approve.
