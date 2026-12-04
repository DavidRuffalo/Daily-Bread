# TD-06 — Roadmap and verification

**Status:** Approved 2026-12-03. F0 and F1 are built. F2 to F4 are built and approved. F5 and F6 are built and approved. F7 is built for demonstration and approved. The visual design is provisional.
**Scope:** build order for [TD-03](TD-03-configuration-experiences.md), [TD-04](TD-04-group-composition-and-widgets.md), and [TD-05](TD-05-community.md). No approved requirement is dropped or deferred.

## 1. Working rules

- Work on `redesign/backend-foundation` or branches from it. **Do not merge to `main`** until §5 is done: `main` deploys to GitHub Pages, and the hosted database lacks M1–M7.
- All development and testing is local (`npm run dev:local`). Nothing touches hosted Supabase.
- Each increment ends with lint, build, tests, verification steps, and a stop for review. Commits only when asked.
- Each increment leaves the app usable.
- From F2, each visual checkpoint is reviewed in the running interface. Passing tests is not visual or UX approval.

Requirements added at approval:

- Widget illustrations and growth animations are starting concepts, not final designs. Widgets keep visual variety; interactions do not all become the same statistics card.
- Other members' personal goals, timelines, progress, and selected widgets stay easy to reach. Only the creator configures or records.
- Community stays prominent at every width.
- Previews cannot write. Period refresh is verified, including an unscheduled day turning into the next expected period. Drafts and retry safety survive uncertain network outcomes.
- F2 and F3 are one integration checkpoint, so guided answers and community publishing work together.

## 2. Increments

| # | Increment | Delivers | Done when |
|---|---|---|---|
| F0 | History reads | Migration in TD-04 §10 | PGlite, local-stack, and API tests pass |
| F1 | Foundation | `lib/api`, types, errors, theme tokens, identity assets, `test:unit`, fixture export, parity test, import rule, CI steps | Fixtures and parity pass; current app unchanged |
| F2 | Group page and check-in | Composition, identity, quick and guided check-in, check-in widgets, history page, motion and viz primitives, My groups on the overview read | Scenarios 16 and 19 pass; legacy check-in forms removed |
| F3 | Community | TD-05 | Scenario 1, and the community parts of 21 and 22, pass; old feed removed |
| F4 | Goals | Three interactions, all goal widgets, milestones, personal region, detail and archive views, own targets, corrections | Goal scenarios pass against seeded data |
| F5 | Creation and management | Studio, identity and check-in editors, preview, manage page | A group can be created and edited without SQL |
| F6 | Goal editors | Shared, personal, sprint, challenge, galleries, order, feature, archive | All 27 scenarios can be configured in the UI |
| F7 | Polish and demonstration | Animation and responsive pass, accessibility pass, demo data, copy review, full scenario walk | §4 complete; reviewed on desktop and phone |

Differences from TD-03 in F5 and F6, kept to finish core features: previews are inert rather than interactive; widget tiles are described and the preview draws them; the studio shows field problems without calling `validate_group_config` while typing; leaving with unsaved edits does not ask; and a goal with history offers Archive, not a prefilled replacement.

F2 and F3 ship back to back: the old feed cannot show new guided answers. Until F5, groups are created by the current form, the current name, question, invite, and member controls stay on the group page, and other settings come from the local seed script.

**Demo and test data** (F2 onward): `scripts/seed-demo.mjs` creates demo accounts and the 07 example groups. It refuses non-loopback targets, using `scripts/local-stack.mjs`. History that the public RPCs cannot backdate is inserted through the private timed functions inside the local database container.

F7 was narrowed to demonstration readiness: a refinement pass over art and layout was left out. Every screen was checked at 320 and 1280 pixels for accessibility violations, overflow and console errors, and all 27 scenarios round-trip through the editors. The full keyboard-only and screen-reader walks, a 200% zoom pass, and the human review on desktop and phone are still to do. The walkthrough is in [demo.md](../demo.md).

Accessibility and reduced motion are part of every increment's exit, not only F7.

## 3. Automated checks

| Command | Docker | Runs |
|---|---|---|
| `npm run lint`, `npm run build` | no | Every increment, CI |
| `npm run test:unit` | no | Pure frontend logic (new, CI) |
| `npm test --prefix supabase/tests` | no | SQL suites, upgrades, parity, fixture drift (CI) |
| `npm test --prefix browser-tests` | no | Mocked browser scenarios, `axe-core`, two widths, reduced motion (CI) |
| `npm run test:concurrency:docker --prefix supabase/tests` | yes | When migrations change |
| `test:local-db`, `test:api`, `test:local` | local stack | End of F0, F2–F7 |

## 4. Acceptance scenarios (07 §8)

Backend behavior is already covered by SQL tests (TD-02 §15). This table verifies the experience. **M** = mocked browser, **L** = local-stack browser.

| # | Scenario | Increment | Automated | Manual check |
|---|---|---|---|---|
| 1 | Daily quick, no goals | F3 | L | Reply credits once; no goal panel |
| 2 | Guided daily | F4 | L | Goal record leaves the question outstanding |
| 3 | Seek First thresholds | F4 | M | Reading pending at 100%, met so far at 75% |
| 4 | 8, 2, 3 workouts | F4 | M | 13 total, 75%, 1 of 3; no ranking |
| 5 | Reading campaign | F4, F6 | L | One record fills both; one celebration |
| 6 | Personal growth | F4, F6 | L | Others see, cannot act or edit |
| 7 | Savings $450 then $600 | F4 | L | Shows $600; both in history |
| 8 | Weekdays plus weekly add | F4 | M | Off-day record kept, no credit claimed |
| 9 | Diet, required response | F4 | L | Done needs text; "not yet" does not |
| 10 | Collective cleanup | F4, F6 | M | No personal quota or measurement widget |
| 11 | Running sprint | F4, F6 | L | One logging control; both advance |
| 12 | Bird challenge | F4, F6 | M | Response stays on the goal |
| 13 | 30-day cycle | F4 | M | Cycle dates shown as Jan 15 to Feb 13 |
| 14 | Friday joiner | F4 | M | Contributes; marked joining next period |
| 15 | Departure | F4 | M | Totals kept; unnamed former entry |
| 16 | Chicago group, other device zone | F2 | M with browser zone set | Dates follow the group |
| 17 | Weekly goal on Thursday | F4 | M | Partial week labelled, not failed |
| 18 | Minimal and maximal widgets | F4, F7 | M, both widths | Same order; no empty panels |
| 19 | Default new group | F2, F5 | L | Name only; participation preselected |
| 20 | Widget defaults | F6 | M, parity | Gallery defaults; all deselectable |
| 21 | Answer and goal response | F3, F4 | L | Exactly one post |
| 22 | Pin and deadline | F3, F4 | M with fixed clock | Pin leaves at midnight; post stays |
| 23 | No eligible members | F4 | M | Neutral, no division |
| 24 | Both individual and collective | F4 | M | Two labelled results |
| 25 | Newcomer partial period | F4 | M | Not penalized |
| 26 | One-time complete challenge | F4 | L | One completion each |
| 27 | Feature then clear | F6 | L | Moves, never duplicates |

**Cross-cutting walk (F7):** keyboard only; screen reader on check-in, one goal of each method, and the studio; 320 px and 200% zoom; reduced motion; two members side by side; previews produce no write requests.

## 5. Release gate (needs separate approval)

1. Approve and run the read-only hosted inspection (TD-01 §10.2).
2. Approve applying M1–M7 and the F0 migration to hosted. Legacy RPCs keep working, so the current site stays usable (TD-01 §8.3).
3. Verify on hosted with test accounts.
4. Only then merge to `main`, which deploys the new frontend.

Deploying the frontend first would break the live site. Demonstrating from the local stack needs none of this.

## 6. Risks

| Risk | Mitigation |
|---|---|
| Client copies of compatibility rules drift | Parity test in CI |
| Hand-written types drift from SQL | Fixtures generated from the real functions; drift fails CI |
| Hand-built charts take longer than expected | Small shared `viz/` set; adding a library needs approval (D2) |
| Page payload grows with many goals | Widgets are computed only when selected. Measured in F7: the largest demo group is 24 kB (3.8 kB compressed) |
| Illustration and copy not final | Isolated in `theme.ts`, `lib/identity.ts`, assets, and `Logo` |

## 7. Next

The release gate (§5), so the demonstration runs on the deployed site. Follow [deploy.md](../deploy.md).
