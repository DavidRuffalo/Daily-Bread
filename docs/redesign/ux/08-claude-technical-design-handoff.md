# 08 — Claude technical design handoff

**Status:** Planning instructions, prepared 2026-12-03 following human approval of the frozen configuration specification. No implementation authorized.

## 1. Mission and authority

Design a repository-aware implementation of Daily Bread's approved group configurator and deterministic participation page. Daily Bread is a two-person UX class project with a video and written deliverable; prioritize coherent real interactions and visual quality, while preserving essential authorization, data integrity and privacy. Do not turn the redesign into a generic form builder, dashboard builder or broad rewrite. The product workshop is finished for this scope.

Read `00-redesign-workflow.md`, this document and `07-configuration-logic-and-group-composition.md` in full first. Read `01-product-direction.md` and `02-accountability-foundations.md` for product intent. Consult the other documents selectively:

| File | Authority and use |
|---|---|
| 00-redesign-workflow.md | Required planning, approval and incremental implementation process |
| 01-product-direction.md | Product purpose and UX principles |
| 02-accountability-foundations.md | Conceptual rationale; older open questions are not instructions |
| 03-goals-and-check-ins-working-notes.md | Historical workshop notes, not current requirements |
| 04-benched-and-future-ideas.md | Deferred ideas, not implementation scope |
| 05-group-check-in-configuration.md | Detailed historical check-in design context |
| 06-goal-and-widget-configuration.md | Detailed historical goal/widget design context |
| 07-configuration-logic-and-group-composition.md | Frozen authoritative product behavior and acceptance scenarios |
| 08-claude-technical-design-handoff.md | Execution instructions for the technical design phase |

07 supersedes conflicting earlier configuration details (including time zones, monthly vs 30-day periods, posts, widget defaults and layout freedom). Follow 00 for process. 08 does not change 07. Examples are scenario data, not hardcoded templates or prescribed UI assets. Do not reopen product brainstorming. Record concrete gaps, propose a bounded resolution and request approval for material behavioral deviations; do not water down approved UX based on speculative effort.

## 2. First session: repository audit and architecture plan (read-only)

Start from the repository root on the intended branch. Read project-specific instructions (including CLAUDE.md if present), inspect Git status and current branch, and identify the actual frontend, backend, packages, routes, data access, migrations, database types, authentication, RLS policies, tests and development workflow. The team expects Vite/Supabase, but verify actual architecture rather than assume. Report exact repository paths and evidence; distinguish observed code, inferred behavior, and unknown deployed state. Do not expose secrets or read credential values unnecessarily; inspect env variable names and example files instead. Do not connect to, write to, or alter a shared/remote database in this phase. If local repository files cannot establish live schema/policy parity, mark the gap and propose a safe verification procedure for approval.

Audit the current flows for group creation, group membership/ownership, group page, settings, check-ins, goals (if any), activity and community. Trace reads and writes and identify existing structures to retain. Note dependencies on teammates' in-progress work. Do not edit existing app files, migrations, configuration, lockfiles, Git history, or database. No installation, deployments, commits, pushes, branch switches or destructive commands. Read-only exploration and explicitly authorized documentation creation are the only actions in this phase.

Produce `technical-designs/TD-00-current-architecture.md` and a concise architecture/dependency outline for TD-01 through TD-06. Identify concrete mismatches, migration risks, reusable components and unknowns. Map every major requirement family in 07 to existing support or a gap. If there is no evidence, say so. Keep the initial audit focused; do not generate all downstream design documents in one enormous answer. Present findings and recommend the next increment. Stop for human review.

## 3. Technical design deliverables (proposed division)

The following is a proposed documentation division, not a requirement to build separate services or introduce additional abstractions. Suggest consolidation if the repository warrants it. Each document must reference the actual inspected repository version and relevant sections/scenarios of 07. Keep one coherent architecture, with explicit cross-document contracts rather than competing designs.

| Document | Required design content |
|---|---|
| TD-00-current-architecture.md | Repository evidence, flow/data map, current schema and permissions, reuse and gaps, constraints, dependency outline |
| TD-01-backend-and-data-model.md | Proposed schema changes and justification; keys, constraints, relationships, configuration and activity persistence, history/versioning, RLS/access matrix, migration/backfill/rollback and environments |
| TD-02-accountability-and-progress-engine.md | Period identity, group-local time, tracking semantics, eligibility, check-in qualification, streaks, thresholds, campaigns, calculation ownership, write/read contracts and tests |
| TD-03-configuration-editor.md | Creation/management/personal editor reuse; inventory mapping, validation and dependencies, graphical selections, previews, draft/save/error states, authorization and integration |
| TD-04-group-composition-and-widgets.md | Deterministic conditional regions, required/optional widgets, selection compatibility and defaults, distinct interaction patterns, responsive composition, accessible growth animation exploration |
| TD-05-community-integration.md | Posts, replies, encouragement, pin lifetime, written check-in responses, goal response boundaries, campaign celebration deduplication, permissions and shared activity contracts |
| TD-06-implementation-roadmap.md | Ordered vertical increments, dependencies, scenario coverage, data migration/testing/rollback gates, demo fixtures and verification steps |

For each design include: approved requirement references; scope/non-goals; current implementation with actual paths/symbols; proposed additions/edits/removals/reuse; data flow and state transitions; access and migration implications; relevant UX states and mockup/preview approach; tests and verification commands appropriate to the actual stack; concrete blockers and proposed decisions; rollout and rollback considerations. Identify new proposed files as proposed, never as existing. Explain tradeoffs and choose a proportionate recommendation. Do not write production code as a substitute for the technical design.

## 4. Backend design gate — highest risk, plan before frontend integration

Prepare TD-01 and TD-02 together or sequentially with a shared contract. Inspect and explain the current Supabase architecture first. Do not presume that a new database, schema rewrite, framework or dependency is necessary.

The design must cover:

- Existing user, group, membership, ownership, invitation, check-in, goal and community records, insofar as they exist. Explain migration mapping for legacy groups, history and missing configuration/time-zone data; propose explicit defaults/backfill where needed and obtain approval for material behavior not in 07. Do not fabricate historical check-ins or goal events.
- One authoritative source for period identities and evaluation in the stored creator IANA time zone. Local-midnight boundaries, Monday weeks, selected weekdays, activation-anchored 30-calendar-date cycles, independent individual/collective/campaign windows, DST, and exclusive deadline cutoff. Explain server-side validation and how all clients see consistent results.
- Activity semantics: Complete deduplicates the applicable completion, Add records legitimate increments, Update replaces current value but preserves history. One qualifying check-in per expected period; quick versus guided, incomplete reports and response requirements. Distinguish retries from genuine repeated increments; propose atomicity, concurrency handling, idempotency and data constraints.
- Expected versus actual membership and versioned expectations; joining, leaving, partial periods, neutral zero-member periods, pending vs closed, target and threshold changes, preservation of closed outcomes, cumulative vs capped progress, check-in vs goal streaks, and incompatible aggregation.
- Shared/personal/collective/Both targets, linked campaign reuse of eligible source activity and independent campaign entries, eligibility windows and one celebration per completed campaign. No duplicate progress entry, check-in or post. Explain source-goal edit/archive and activity correction proposals without silently erasing historical facts.
- Permissions at the data/API layer, not just hidden UI: owner management; member participation; member-owned goals when allowed; membership isolation and response visibility; no privilege escalation or cross-group reads/writes; protected service-role credentials. Show role × operation access matrix and corresponding test plan. Propose behavior for revocation of personal-goal permission.
- Where calculations occur, how derived views/aggregates stay consistent, how records are updated or recomputed, and how correctness is validated. Prefer the simplest repository-compatible approach that preserves approved behavior; do not introduce infrastructure without concrete need.

Migration plan: identify exact migration files to create (proposed), dependencies, schema/data changes, preflight checks, backfill validation, generated type/client changes where relevant, staging/local testing, and a realistic rollback or forward-recovery plan. Explicitly distinguish reversible code changes from potentially irreversible data changes. Use a local or isolated development database with synthetic fixtures first; no live/shared schema or data modifications without a separate explicit human approval of target environment and migration. Do not print, commit, or transfer secrets. Do not assume a backup exists; specify how it would be verified before risky operations.

Backend approval gate: both humans should understand how the data model supports 07 and how current data is protected before authorizing schema changes. No frontend implementation against an unapproved contract. A read-only live inspection, if necessary, also needs explicit authorization and an identified environment.

## 5. Frontend and community design gate

Translate 07's inventory, dependency tree and compatibility matrix into a single coherent configuration/editor model that the actual app can support. Reuse existing shared components where appropriate; keep owner and member participation pages the same, with authorized management separate. Provide distinct creation and editing experiences using shared editor logic. Make graphical choice tiles, examples, progressive disclosure, live sample-data previews and supporting-widget multiselect first-class requirements. Preview must never write actual activity. Resolve sensible initial defaults and preserve explicit user selections on edits. Show how invalid combinations are prevented and backend validation remains authoritative.

Map configuration to required interactions plus optional supporting widgets and deterministic page regions. No user-managed freeform positions, resizing, per-group themes or duplicated goal entry. Explain empty states, loading/saving/error and success feedback; side-by-side widgets where space permits and responsive stacking on narrow screens; clear distinctions between personal/group and check-in/goal. Community always accessible, including no-goal configurations. Preserve goal order and feature promotion without duplication. Include concrete visual exploration of seed-to-sprout/harvest feedback, varied widget treatments, icon library and responsive banner crop, with reduced-motion support. Final assets, copy and layout refinements remain subject to human review; do not substitute generic form screens simply for implementation convenience.

Use the publishing rules in 07 precisely: ordinary textless check-ins and goal activity/goal responses do not automatically publish; attributed written check-in responses do, once; explicit posts/replies remain in context; reactions do not count for check-in or create posts; campaign completion creates one celebration; daily pins expire at group-local midnight. Design permissions, integrity and failure handling around these linked effects.

## 6. Proposed incremental implementation sequence (not authorization)

After TD-00, approve backend contracts (TD-01/02) and frontend/community designs (TD-03/04/05), then approve a coherent TD-06 roadmap. Adjust the sequence to actual dependencies. Example vertical increments:

1. Safe foundation and minimal group: approved local migrations/data access, group identity/time zone, daily/weekly/selected-day quick/guided check-in, membership/permission behavior, minimal deterministic page and community integration necessary for check-in qualification.
2. Shared goal editor and core activity: Complete, Add, Update; independent time windows and response rules; first functional widgets and core progress. Demonstrate one realistic group end to end before scaling.
3. Target variation, personal goals, collective/Both, aggregation and streaks; threshold/membership transitions and widget compatibility/defaults.
4. Linked and independent campaigns, milestone celebrations and remaining community behavior; feature/order controls; cover all remaining 07 cases.
5. Responsive and visual polish throughout (not postponed entirely to the end), accessibility, demo fixtures and final regression/user-flow verification.

These are candidate increments, not newly approved scope or a mandate to implement backend and UI in separate monolithic phases. Ensure every increment is reviewable and leaves the app in a working state. Do not bypass approved behavior to ship faster; raise actual blockers for scope review. Keep unrelated auth/account/homepage changes and 04 backlog out of scope unless separately approved or necessary to resolve an identified dependency.

## 7. Testing, traceability and handoff between sessions

Convert all 27 acceptance scenarios in 07 §8 into a traceability matrix (scenario, responsible increment, data/calculation test, UI/manual verification, result). Add necessary negative tests: nonmembers, unauthorized owner actions, duplicate writes/retries, concurrent activity, wrong time-zone/device clock, DST, period boundary, membership changes, missing required responses, disabled widgets, incompatible config, migration/backfill correctness. Include mobile/desktop and accessible keyboard/reduced-motion checks. Test real persistence and reload where applicable, not just mocks. Avoid claiming tests passed without running them; report commands, actual results, and untested items.

Use deterministic synthetic demo data and a separate local/test environment. Do not clear a shared database for fixtures. Verify a minimal group, Seek First, Iron Pumpers, a changing-value group and a campaign scenario; these are examples, not hardcoded templates.

At every implementation checkpoint (only after explicit approval): record exact scope, branch/base revision, changes, migrations (including whether applied and where), tests, user verification steps, remaining issues and deviations. Update a short progress record or roadmap with the next approved/unapproved increment. Stop for human testing and review before moving on. Do not commit/push/merge automatically. Coordinate PRs and migration ordering with the teammate.

## 8. Working with Claude Code and controlling usage

Suggested repository folder layout (adapt to existing conventions; not a requirement):

```text
<repo>/
  docs/redesign/ux/                 # unchanged 00–08 files
  docs/redesign/technical-designs/  # TD files and scenario traceability
```

Keep the product spec in version control so both teammates use the same frozen reference. Avoid making every long document an always-loaded CLAUDE.md import; a short pointer in existing project guidance is enough if the team approves it. Read 00, 07 and 08 for architecture planning; use relevant sections and approved TD documents in later sessions rather than repeatedly ingesting every historical note. Keep a fresh session for major phases, with explicit paths and a short handoff. Use plan/read-only mode for exploration; if mode prevents writing Markdown, review the plan first and explicitly permit *only* technical-design Markdown writes in the designated directory. Never accept a generic permission prompt as authorization for source implementation or database writes. Review diffs.

Model recommendation (not binding; plan availability varies): Opus 5.5 at high effort for architecture and backend/data model review; Sonnet 5.5 at medium or high effort for scoped frontend design, implementation and tests; Haiku 5.5 optionally for simple mechanical tasks, not core schema/security/progress decisions. If credits are tight, use Sonnet for first audit and routine work, then Opus for focused review of TD-01/02 and risky changes. Avoid parallel agents, maximum effort and unnecessarily huge context by default. Check your subscription/usage and whether API-key billing is active before starting. No exact credit estimate is promised.

## 9. Copy/paste first prompt (Claude Code at repo root)

Adjust the folder paths if your repository uses a different docs structure.

> We are redesigning Daily Bread. This session is technical design only, not implementation. Read `docs/redesign/ux/08-claude-technical-design-handoff.md`, `00-redesign-workflow.md`, and `07-configuration-logic-and-group-composition.md` in that same folder in full; consult the other 00–08 files as relevant, using their authority rules. 07 is frozen and wins over conflicting older notes. Inspect this actual repository, current Git state, frontend, Supabase schema/migrations, auth/RLS, data access, routes and tests. Do not assume facts not evidenced in the repo. Do not edit application files, install dependencies, modify any database, or commit/push. Do not access credentials or expose secrets. Follow the read-only audit in 08 §2. First produce TD-00 and an architecture/dependency outline for TD-01 through TD-06. Identify concrete blockers, data migration risks, unknown deployed schema state, and any material decisions needing human approval. Do not simplify approved UX or implement. Present findings first; if plan mode prevents writing the requested Markdown, wait for my explicit docs-only permission. Stop for review before proceeding to the backend design.

Follow-up after the audit is reviewed:

> Proceed with technical design only for TD-01 and TD-02, using the approved audit, 07 and 08 §4. Produce concrete repository-aware schema/migration and progress-engine designs, authorization matrix, data/write/read contracts and acceptance test mapping. Do not edit source or migration files or connect to/change any database. Present tradeoffs, blockers, and unresolved decisions for review. Stop before implementation.

For implementation, once a specific increment is approved:

> Implement only [approved increment] from [approved TD documents and revision]. Follow 07 and 00. Verify the current branch and relevant code first. Do not apply migrations to a shared/remote database or commit/push unless separately authorized. Run relevant tests in the approved environment. Report changes, test results, manual verification steps, remaining gaps and any deviations; stop for human review.

## 10. Completion criteria for this phase

Technical design is ready when the team can trace all frozen rules to concrete repository-aware data and UI designs, migration and security risks have explicit mitigation, major ambiguities are approved or clearly deferred without undermining the demo, and a staged roadmap with acceptance tests exists. A technical document or approval to write it is not approval to implement. No more configuration workshop unless a real blocker requires a human product decision.
