# 06 — Goal and widget configuration

**Status:** Working UX specification, not an implementation authorization. Consolidates the workshop decisions following `05-group-check-in-configuration.md`. Earlier exploratory notes remain historical context; newer explicit decisions take precedence. Open questions and provisional defaults below require review. Claude must inspect the repository and produce a codebase-aware technical design before implementation, following `00-redesign-workflow.md`.

## 1. Product and interaction principles

- Every active group has recurring group check-ins. Goals are optional, and shared and member-defined goals can coexist. Shared objectives take visual priority over personal objectives.
- Goal completion and accountability participation are separate. A qualifying goal update counts toward a quick group check-in, but does not bypass a guided check-in's required response. One member receives at most one group check-in credit per expected period.
- Prefer cumulative accomplishments over punitive goal-failure imagery, but allow goal streaks as an optional visualization. Check-in and goal streaks must be explicitly labeled and independently calculated.
- Preserve identifiable contributions to encourage interpersonal support; avoid anonymous or competitive presentation as the default. Community interaction should remain connected to the relevant objective and period.
- Favor visual selection tiles with meaningful icons, examples, live widget previews, and subtle animations over radio-button-heavy configuration or generic form builders. A simple daily goal should require very little configuration. These are interaction principles, not a mandated screen sequence.

## 2. Working configuration inventory

| Setting | Values / behavior | Default or disclosure |
|---|---|---|
| Goal identity | Name; purpose/description as appropriate | Name first; exact optional fields and wording unresolved |
| Progress-recording method | Mark an activity done; build up a total; track a changing value | Visual tiles with examples and preview; wording provisional |
| Timeline | Daily, weekly, monthly, one-time | Show relevant period options; one-time can optionally have a deadline; exact defaults per method TBD |
| Completion expectation | One activity per day, or a target number of distinct completed days in a longer period | Daily implies one; other counts disclosed when relevant; one-time completion is also a candidate |
| Numerical unit and target | Creator-defined measurement and quantity | Only for compatible numerical goals; exact constraints TBD |
| Measurement direction | Increase or decrease toward a target | Only for changing-value goals; baseline handling TBD |
| Individual expectations | Same target for every participating member, or personalized targets if enabled | Shared expectation is default |
| Collective target | A common aggregate milestone, potentially alongside individual expectations | Optional for compatible shared goals; exact timeline and linkage TBD |
| Member-defined goals | Owner may enable members to create their own objectives with the reusable goal editor | Owner-controlled; independent goals may coexist with shared ones |
| Goal-specific reflection | Optional or required written response, with relevant prompt | Disclose only when configured; exact response behavior still to refine |
| Primary interaction widget | Automatically supplied for the configured goal | Required; not a separate enable/disable setting |
| Supporting widgets | Compatible visualizations, multiselectable | Optional; cumulative progress favored; exact default selection TBD |
| Group streak threshold | Minimum percentage of expected members satisfying the relevant condition | Disclose for a group streak where a member threshold makes sense; exact default and increments TBD |

Personal goal creators can configure relevant goal-specific reflection requirements for their own goals, if permitted to create those goals. This does not change group-level check-in rules or grant group management permissions.

## 3. Dependency model

```text
Goal identity
  -> Progress-recording method
     -> Complete activity: record completion; establish frequency/count expectation
     -> Build up total: define unit and target; record incremental amounts
     -> Track changing value: define unit, target and direction; record current value
  -> Timeline: daily / weekly / monthly / one-time
     -> One-time: optional deadline
  -> Participation model (shared goals)
     -> Individual expectation: same or personalized target
     -> Collective target: available for compatible data
     -> Both: one activity contributes to both, without duplicate logging
  -> Optional goal-specific reflection
     -> Required or optional; define relevant question
  -> Automatically provide primary interaction widget
  -> Select compatible supporting widgets (zero or more)
     -> Group streak enabled and threshold applicable: disclose threshold
  -> Preview and organize member experience
```

The dependency model is not necessarily a wizard or a navigation tree. Personal goal editing reuses relevant branches, but excludes authority over group-wide configuration. Exact compatibility, timeline combinations, and the collective target model are still under design.

## 4. Progress semantics and provisional logic

| Method | Member interaction | Interpretation |
|---|---|---|
| Complete | Mark that an activity occurred (e.g. reading today) | Record a completion, generally once per distinct day in the recurring reading example; longer evaluation periods can count completed days |
| Add | Log an increment (e.g. two workouts or 15 pages) | Add to the relevant total; multiple legitimate contributions can occur in a day |
| Update | Record current measurement (e.g. savings balance) | Replace displayed current value, retain prior measurements; do not sum successive snapshots |

Member input and evaluation period are distinct. Daily Scripture reading and five days of reading per week may use the same daily completion interaction. Group check-in cadence is also independent of goal evaluation cadence.

For individual targets, group summaries can derive cumulative quantities, number of targets achieved, and percentage of combined targets. Example: members with targets of four workouts each complete 8, 2 and 3 workouts. Total accomplishments = 13, capped progress toward combined individual targets = 9/12, members meeting their targets = 1/3. Extra workouts are celebrated but do not fulfill another person's individual commitment. A separately configured collective target may legitimately use the full total. Do not aggregate incompatible units or equate independent goals through an arbitrary universal percentage.

Preserve historical activity and applicable expectations independently of selected widgets. A changed target, period, or streak threshold must not silently rewrite historical accomplishments. Exact effective dates, data representation, and historical calculation rules remain open. Do not infer a database schema from this document.

## 5. Widget model (agreed direction)

### Primary interaction widgets

Each group has its check-in interaction and each configured goal has an automatically available interaction for recording progress. The primary widget may also contain progress, status and feedback. Examples: completion action and calendar, incremental contribution control and progress bar, measurement entry and history. It should remain accessible even if all optional supporting widgets are disabled.

### Supporting widgets

Additional visualizations are optional and multiselectable. They enrich the check-in or goal they belong to. Their meaning is derived from the source expectation, not a disconnected set of independently configured tracking rules.

| Supporting widget | Source / compatibility | Additional options (working proposal) |
|---|---|---|
| Personal check-in streak | Group accountability | None beyond schedule |
| Group check-in streak | Group accountability | Participation threshold |
| Cumulative check-ins | Group accountability, personal or collective | Reporting period; define whether counting days or member-period credits |
| Personal goal streak | Compatible recurring personal or shared objective | Goal evaluation rules |
| Group goal streak | Compatible recurring shared objective | Completion threshold for individual expectations; collective-target rule for collective objectives needs confirmation |
| Cumulative goal accomplishments | Compatible completion/add goals | Reporting period, personal or group scope |
| Personal target progress | Individual expectation | Current progress and target |
| Collective milestone | Compatible collective target | Current contributions and target |
| Measurement history | Changing-value goal | Reporting period; individual/group aggregation only where meaningful |

This is a starting compatibility inventory, not an exhaustive final matrix. In a check-in-only group, do not require a duplicate goal called “check in” or show a redundant goal streak. Clearly distinguish personal versus group and check-in versus goal metrics in labels.

### Group streak thresholds

Owners can configure the participation threshold to preserve shared streaks without needing to remove less consistent members. For a four-person group, a 75% threshold requires three eligible members. Check-in streaks count qualifying accountability participation; goal streaks count accomplishment of the relevant goal. They may have independent thresholds. A lower group threshold never removes individual expectations. A still-open period should be presented as in progress, not already failed. Exact eligibility, rounding beyond the illustrative threshold, defaults, threshold changes and membership history require technical and UX review.

## 6. Layout and visual direction

Organize the experience around group accountability, shared objectives, and personal objectives rather than a flat wall of disconnected statistics. Goal containers with related supporting widgets are an agreed direction to explore. Give widgets distinct, purpose-driven designs and natural sizes; place compatible tiles side by side when space permits. Preserve responsive behavior and clear action hierarchy. Potential visual treatments include illustrated streak tiles, circular progress, calendars, segmented bars, measurement history, and an accumulated harvest.

Explore drag-and-drop organization and predefined widget sizes; exact customization model and responsive placement are not approved. The seed/sprout check-in animation and communal harvest visualization are required visual design explorations, not finalized assets or a commitment to a particular animation technique. Explore daily pinned discussions; optional guiding prompts belong in community posts rather than persistent check-in settings. Group appearance direction: shared app theme, group icon library and responsive banners; no per-group themes. Exact asset upload and crop controls remain undecided.

## 7. Scenario tests to carry into configuration validation

| Scenario | Expected configuration / experience |
|---|---|
| Seek First | Daily completion, optional reading reflection, separate quick check-in credit, selectable personal/group reading progress and streaks |
| Iron Pumpers | Add workouts to a weekly target; optional personalized numerical targets; daily check-ins remain separate; group cumulative workouts |
| Financial Accountability | Update savings balance toward a one-time target with optional deadline, or add savings contributions; weekly check-ins; avoid summing balances across time |
| Focus Accountability | Daily accountability without requiring a measurable goal; posts and replies support community engagement |
| Personal Growth | Common check-in rhythm, different member-defined objectives, clear individual goal widgets, meaningful collective participation statistics |
| Diet group | Daily completion, optional or required food reflection; goal streak if chosen; honest incomplete updates can still satisfy quick accountability |
| Group reading milestone | Daily individual reading expectations plus a collective target; one reading contributes once to each applicable metric |

Test unfamiliar scenarios before approving the final configuration UI. Verify users can create their own objectives without learning internal terms or relying on our example groups.

## 8. Remaining design work

- Refine tile labels, preview designs, goal timeline wording, and optional/required goal reflection interaction and community presentation.
- Define the complete capability and compatibility matrix, including measurement baselines, recurring measurement evaluation, collective targets, and independent personal-goal permissions.
- Decide how individual and collective targets with differing periods are linked without duplicate activity.
- Resolve exact group streak conditions, thresholds, membership denominators, historic changes, and cumulative reporting definitions.
- Specify responsive widget composition, who can arrange widgets, featured goals, overflow and defaults, and how members navigate to detailed activity and history.
- Keep benched ideas in `04-benched-and-future-ideas.md`; do not silently expand this scope with vacations, advanced time windows, polls, or other deferred concepts.

The inventory, dependency model, preliminary logic and scenarios are working artifacts. Finish and reconcile them with mockups before asking Claude for technical design. Claude should identify actual affected code, data and permissions, document concrete changes and tests, and obtain human approval before editing application code.
