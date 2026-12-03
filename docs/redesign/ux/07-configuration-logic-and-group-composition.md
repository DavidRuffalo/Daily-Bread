# 07 — Configuration logic and deterministic group composition

**Status: APPROVED — configuration specification frozen 2026-12-03.** All four decision bundles and the five final review sections were approved by the human owner. This is the authoritative product-behavior reference for repository-aware technical design, not authorization to implement. `05` and `06` retain rationale and earlier explorations; this document supersedes conflicting earlier configuration decisions. Follow `00-redesign-workflow.md` for repository inspection, technical design, approval, and incremental implementation. Any material departure from this frozen behavior requires explicit human approval.

## 1. Scope and vocabulary

The deliverable is a configuration system that produces a usable group participation page, not a dashboard builder or generic form builder. Every active group has recurring accountability, optionally shared goals and optionally member-created goals. The same activity can satisfy multiple relevant expectations without duplicate entry. Check-in credit and goal accomplishment are independent facts. A missed goal does not negate an honest check-in. Owners and ordinary members use the same participation page; owner-only configuration is separate. Creation and management reuse the relevant editors.

Status notation: **A** = approved product behavior; **D** = delegated technical or visual design detail, not a new product requirement. The technical-review boundary is in §9. Example wording and graphics are not final UI assets. No database schema, component names or file paths are prescribed.

## 2. Configuration inventory and dependencies

| Setting | Values / control | Default | Visibility / dependency | Authority | Status |
|---|---|---|---|---|---|
| Group name | Text | None; required | Always | Owner | A |
| Description | Text | Empty | Always available | Owner | A |
| Group icon | Visual icon library | Neutral app-selected icon | Always available | Owner | A |
| Banner | Image with responsive crop/presentation | App default | Always available | Owner | A; asset acquisition/upload/crop mechanism D |
| Check-in schedule | Daily, weekly, selected weekdays | Daily | Always; selected days reveals clickable week, at least one day | Owner | A |
| Check-in mode | Quick, guided | Quick | Always; visual experience selection | Owner | A |
| Required check-in question | Text | None | Guided only; nonblank to activate | Owner | A |
| Check-in supporting widgets | Multiselect from §6 | Current member participation preselected; other metrics optional | Always available; primary action not removable | Owner | A |
| Group check-in streak threshold | Percent of expected members | 100% | Only when group check-in streak selected | Owner | A; exact control increments D |
| Shared goals | Zero or more | None | Optional reusable goal editor | Owner | A |
| Personalized target permission | Same target or member-selected numeric target | Same target | Within compatible shared individual goal | Owner enables; member sets own permitted target | A; method-specific bounds §4; technical numeric limits D |
| Independent personal goals | Allow/disallow creation | Off | Group member capability | Owner enables; member creates | A |
| Campaign type | Linked Goal Sprint / independent Community Challenge (working names) | None | Optional; linked requires compatible source; see §4 | Owner | A; copy D |
| Goal ordering | Ordered shared goals | Creation order | When multiple shared goals exist | Owner | A |
| Featured goal | Optional designated shared goal/campaign | None | When shared goals exist | Owner | A |
| Featured discussion | Pin community post for current day | None | Community action, not creation setting | Owner | A; expires at group-local midnight |

No per-group theme, custom fonts, freely placed/resized widgets, separate layout builder, check-in instructions, optional persistent check-in prompt, group timezone setting, accountability toggle, or goal-activity-qualifies toggle. The app uses shared styling. Group schedule and goal schedule are separate. A: capture the group creator's named time zone at creation and retain it as a group property. All group-scoped periods, goals (including member-created goals), deadlines and streaks use that time zone, not the viewing member's device time zone. No visible time-zone setting in demo. Claude determines repository-aware persistence and authoritative boundary calculation, with daylight-saving handling.

### Goal editor (reused by owner and permitted personal-goal creator)

| Setting | Values | Default / dependency | Status |
|---|---|---|---|
| Goal name | Text | Required | A |
| Progress interaction | Mark an activity done / Build up a total / Track a changing value | No preselection; selection tiles, examples and widget preview | A; final copy D |
| Rhythm | Daily / Weekly / Every 30 days / One-time | Suggest daily for Complete, weekly for Add, one-time for Update; all four remain available | A |
| Deadline | Date | Optional; only one-time | A |
| Completion target | One daily completion or count of distinct completion days per period | Daily and one-time = 1; weekly/30-day cycles disclose count; collective target separate | A; bounds §4 |
| Unit | User-defined count/measurement unit | Required for Add/Update; no arbitrary unit needed for Complete | A |
| Numeric target | Number | Required for individual Add/Update target; collective-only uses collective target instead | A; validation §4 |
| Measurement direction | Increase / Decrease | Required for Update | A; evaluation §4 |
| Starting measurement | Member's first recorded value | Only Update; needed for baseline-relative percent, not for absolute target attainment | A |
| Shared goal participation | Individual targets / Collective target / Both | Individual targets | A; compatible combinations §4 |
| Individual target variation | Same / Personalized | Same; only if individual numeric/count targets exist | A |
| Collective target | Positive quantity/count and timeline | Only collective or both, Complete/Add; independent rhythm if both | A |
| Goal response | None / Optional / Required | None; optional/required reveals custom prompt | A; behavior §4 |
| Goal question/action copy | Generated from goal name; optional custom question | No extra required field | A direction; copy D |
| Supporting widgets | Multiselect compatible widgets | Primary interaction includes basic status/progress; supporting defaults §6 | A; defaults §6 |
| Group goal streak threshold | Percent | Only compatible recurring shared individual-target streak selected; 100% default | A; exact control increments D |

An independent personal goal has only its creator's individual expectation. It has no collective target or group-streak settings. Member can choose response requirements and personal supporting visualizations for that goal; no authority over other members' goals, group settings or shared layout. Personalization of a shared target does not grant permission to redefine its activity, units, rhythm or response requirement.

### Dependency tree (logical, not a prescribed wizard)

```text
Group identity -> icon + banner
Check-in (mandatory) -> schedule -> selected weekday picker if needed
                    -> quick OR guided -> required question if guided
                    -> supporting widget gallery -> threshold if group streak
Shared goals (optional, repeatable)
  name -> Complete | Add | Update -> method-specific fields
       -> rhythm -> optional deadline if one-time
       -> individual | collective | both (compatible methods only)
          -> individual: same/personalized target
          -> collective: count/amount + applicable rhythm
       -> response: none | optional | required -> prompt if enabled
       -> automatic primary interaction + compatible supporting widget gallery
          -> group threshold if applicable
       -> live member preview
Campaign (optional) -> linked sprint: existing compatible goal + independent target/window
                    -> independent challenge: new goal editor + own interaction
Allow personal goals? -> member uses applicable individual-only goal editor
Compose group automatically -> identity + accountability + objectives + community
```

## 3. Check-in and activity qualification

| Recorded event within expected check-in period | Quick earns credit | Guided earns credit | Goal effect | Community effect |
|---|---|---|---|---|
| Visit/read group page | No | No | None | None |
| Direct check-in | Yes | Only with required answer | None | No post for textless action; written check-in response publishes once |
| Goal completion / positive increment / current measurement | Yes | No by itself | Apply method rules | Update widgets; goal response stays with goal record, no automatic post |
| Explicit incomplete goal report | Yes | No by itself | Incomplete, not successful | No automatic goal post |
| Publish ordinary post or reply | Yes | No by itself | None | Publish once in original context |
| Submit required guided answer | Yes if ordinary qualifying post/update | Yes | None unless explicitly recording goal too | Publish one attributed community post |
| React/encourage | No | No | None | Reaction only |
| System campaign celebration | No | No | No new progress | One celebration per completed campaign (A) |

One credit per member per group per expected period, even with multiple qualifying actions. No credit for system-generated posts. Group check-in remains accessible if all goals/supporting widgets absent. Guided mode shows outstanding answer clearly, even if goal progress is already saved. Never infer a failed goal from missing check-in; distinguish unreported, reported incomplete and complete. Off-schedule contributions remain meaningful; do not award scheduled check-in credit outside expected periods or credit activity toward another period. Weekly means once in the week, selected weekdays means each chosen day. Exact boundaries in §5.

## 4. Goal capability and evaluation matrix

The method/timeline matrix and collective compatibility were approved in bundle 2; the final review approved the completion and default rules below.

| Method | Daily | Weekly | Every 30 days | One-time (optional deadline) | Record action |
|---|---|---|---|---|---|
| Complete | 1 distinct completion day | N distinct days (1–7) | N distinct days (1–30) | Complete once | Mark done or report not yet; no duplicate completion for same day in recurring goals |
| Add | Sum increments in day | Sum increments in week | Sum increments in 30-day cycle | Sum since start until completed | Add positive finite amount; repeated genuine contributions allowed |
| Update | Latest value in day | Latest value in week | Latest value in 30-day cycle | Latest measurement vs target; finish on first attainment | Record current value; previous measurements retained, not summed |

Every 30 days means consecutive, nonoverlapping cycles of 30 calendar dates in the group time zone anchored to the goal/target activation date (not calendar months or rolling windows). Shared goals use a common activation-date anchor, not each member’s join date. Independent personal and collective timelines each use their own applicable anchor. Recurring periods preserve history; start a new period's evaluation when boundary passes. Update does not reset the physical measurement or erase history; a recurring period needs a new observation to claim success. Increasing target is met at or above target; decreasing at or below. Missing observation remains unreported, not zero. Baseline-relative progress may regress; clamp displayed bar to 0–100%, retain actual values. No baseline -> show current value/target without invented percent. If baseline already meets target, show achieved rather than divide by zero. Add targets can be exceeded; keep actual totals. Input validation: nonblank names/required prompts/units, finite values, positive targets for counts/increments, positive increments, integer distinct-day counts, consistent measurement targets and directions; do not force all measurement units to integers or forbid legitimate zero values.

### Participation compatibility

| Mode | Complete | Add | Update | Member sees |
|---|---|---|---|---|
| Same individual target | Yes | Yes | Yes | Own target, progress and appropriate group summary |
| Personalized individual target | Count-based recurring goals | Yes | Yes | Own target, shared activity/unit, group attainment summary |
| Collective-only target | Yes: count member completions | Yes: sum contributions | Not offered for demo | Shared milestone and own contribution, not an invented personal obligation |
| Both | Yes | Yes | Not offered for demo | Individual expectation plus shared milestone |
| Independent personal goal | Yes | Yes | Yes | Own progress, not an aggregate of incompatible activities |

For Complete/collective, count distinct member-day completions for recurring activities; genuinely one-shot activities count each member once. A recurring collective-only Complete goal counts at most one completion per member per day. A linked sprint inherits the source activity’s counting semantics, not a new one-time completion limit. An independent one-time Complete goal or campaign counts one completion per participating member; use Add for repeated occurrences. A personal recurring completion and a collective campaign may have separate evaluation windows; record the activity once, evaluate it in both applicable windows. Do not ask for duplicate entry. Compatible collective progress sums real contributions, including excess above a member's individual target. No mixed-unit aggregates. Update snapshots do not accumulate across time; collective Update is intentionally excluded as an approved demo guardrail, not a universal impossibility.

### Campaign configurations (A core rules; working names)

| Rule | Goal Sprint (linked) | Community Challenge (independent) |
|---|---|---|
| Source | Existing compatible shared Complete/Add goal | New temporary objective using the same goal editor |
| Tracking method and units | Inherit from source; no conflicting override | Choose from compatible goal methods; collective Update remains excluded |
| Target and timeline | Independent one-time collective target, optional deadline | Own one-time target, optional deadline |
| Primary logging | Existing source goal interaction only | Own primary interaction |
| Eligible activity | Matching source events in active campaign window only; no pre-launch activity | Own recorded events in active campaign window |
| Presentation | Milestone linked to source, no duplicate action | Campaign goal container with action and milestone |
| Completion | One automatic celebration per completed campaign | Same |

A linked campaign never requires another progress submission. An event can contribute to source individual/collective targets and each applicable linked sprint once. Example: log a 5-mile run once; add 5 to personal weekly running progress and 5 to a currently active 50-mile group sprint. Independent bird-sighting challenge uses its own count and can have a text goal response; no image support or species recognition required. Ordinary campaign logging follows the goal feed rules; only campaign completion automatically generates a milestone post. Exact name/copy, source-goal edits/archive during a sprint, and placement details are implementation/design review items; preserve the approved one-record behavior. Source selection is limited to shared compatible Complete/Add goals; do not sum Update snapshots. A sprint with no deadline remains active until accomplished. Campaign features reuse goal tracking, not a separate tracking engine.

### Goal response behavior (approved)

For a goal with a required response, a successful progress record needs a nonblank answer; incomplete reports remain possible and can carry optional context. For quick group check-in the submitted progress/report qualifies; for guided group check-in it cannot substitute for the separate group answer. Required group and goal answers are distinct unless a later approved UX deliberately unifies them. Written goal responses remain attached to goal activity and do not automatically generate posts. A member can deliberately publish a separate community post or reply; do not require this to record progress. Written group check-in responses generate one community post; ordinary textless check-ins and goal progress generate none. Do not duplicate posts or check-in credit when a single action satisfies multiple expectations. Show the response destination before submission. Owner controls shared prompts; permitted personal creator controls own prompts.

## 5. Progress and streak logic

| Metric | Calculation / interpretation |
|---|---|
| Personal check-in streak | Consecutive expected periods with credit, not necessarily calendar days |
| Group check-in streak | Consecutive expected periods where credited eligible members / eligible members >= configured threshold |
| Personal goal streak | Consecutive recurring goal periods where own target is met |
| Group goal streak (individual expectations) | Consecutive goal periods where members meeting own targets / expected goal participants >= its own threshold |
| Group goal streak (collective-only) | Consecutive recurring periods meeting collective target; no separate member % threshold |
| Both-target group goal streak | Individual-target threshold streak; optional separately labeled collective milestone progress; no extra collective streak in demo |
| Cumulative personal/group check-ins | Count credited member-periods, label units/window clearly; do not call group sum days |
| Cumulative completion/add | Count completions or sum recorded amounts in selected window, personal or group |
| Combined individual attainment | For same compatible additive/count unit, sum min(actual,target) / sum targets; separate actual total and number of members meeting target |
| Personalized measurement attainment | Count members meeting own targets; do not sum successive snapshots or average unrelated percentages |
| Collective milestone | Actual compatible contributions / collective target; retain actual total beyond 100% |

Example: three members each target 4 workouts, complete 8/2/3. Actual group total = 13; combined individual attainment = 9/12 = 75%; members meeting target = 1/3. The extra 4 count toward a separately configured collective workout target but not another member's individual obligation. No leaderboard default.

### Approved period boundaries and streak evaluation (bundle 3)

| Schedule | Evaluation window in stored group time zone |
|---|---|
| Daily | Local midnight inclusive to next local midnight exclusive |
| Selected weekdays (check-in) | Each selected local calendar day; unselected days do not interrupt streaks |
| Weekly | Monday midnight inclusive to following Monday midnight exclusive |
| Every 30 days | Consecutive 30-calendar-date cycles anchored to target activation date; no rolling window |
| One-time | Activation through attainment or optional deadline; no recurring streak |

Use independent check-in, individual goal and collective goal periods. Date-only deadlines end on the selected group-local day (next local midnight is the exclusive cutoff). Use a named zone, not a fixed offset; a local day need not have 24 hours. The backend design must guarantee a common period identity and consistent results for every viewer.

Thresholds independent for check-ins and goals; lower group threshold never removes personal expectations. A: default 100%; owner-adjustable; required count = ceiling(eligible count × threshold/100). Show the resulting member count. Exact slider/percentage increments are delegated UI design details; thresholds must be greater than zero and at most 100%. A period with zero eligible members is neutral for membership-based group streaks: neither extend nor break the streak. It never creates automatic success. Off-schedule days do not create expected periods. An open expected period that has not met its condition is pending, not a failure. Show achieved status once the condition is met; for changing-value goals or changing eligible membership this is provisional until close. Only a closed unsuccessful expected period breaks a streak. Preserve previous accomplishments and longest streaks. One-time targets do not generate streaks.

### Approved membership and expectation transitions

| Event | Current open period | Next applicable period / historical treatment |
|---|---|---|
| Member joins during an active period | Immediately allow check-ins, goal progress, community participation, personal credit and eligible collective contributions. Do not count the newcomer in the required group streak population (numerator or denominator) for that already-open period. | Include member in expected population next period for each independent schedule. Do not change closed periods. |
| Member leaves during an active period | Remove member from remaining group streak expectation (both numerator and denominator); preserve their genuine recorded contributions and historical participation. | Exclude from future expected periods; never repair or recompute a closed streak through removal. |
| Owner changes threshold or recurring target | Existing expectation remains for current open period. | New setting applies next applicable period; old evaluations retain their original expectations. |
| Weekly goal created midweek | Allow logging and show progress immediately. Partial first week allows success but an unmet target does not break a streak. | First full Monday-start week begins mandatory streak evaluation. Prior activity remains in history and eligible collective totals. |
| 30-day goal created | Start first 30-day cycle on activation date. | Same anchor for shared goal participants, regardless of join date. |
| Supporting streak widget disabled | Hide visualization, retain data. | Restore visualization without erasing history. |

These rules distinguish participation from expected membership; never block progress merely because a member joined or a goal was created during a period. Threshold-eligible successes and actual contributions are separate metrics. A newcomer may achieve their personal goal during their partial first period; an unmet target in that partial period does not break their streak. Normal personal goal evaluation begins with their first full period. An empty eligible population is neutral for group membership-based streaks, as specified above. Technical design must explain authoritative time, historical expectations, membership transitions, integrity and migrations without quietly rewriting historical facts. No configurable grace, absences or international deadlines in this scope.

## 6. Widget compatibility matrix

Primary interactions are not selectable extras. The owner/member selects zero or more compatible supporting widgets; presentation alone never deletes underlying records. Group scope and personal scope must be explicit in names. A selected streak reveals its threshold control only if relevant.

| Widget | Source / compatible configuration | Scope | Required? / natural presentation |
|---|---|---|---|
| Check-in action | Every group; quick/guided | Personal | Required; distinctive growth feedback; guided answer when needed |
| Current participation | Every group | Group | Recommended and preselected; member avatars/count |
| Check-in streak | Every schedule | Personal | Optional; compact illustrated count, label periods |
| Group check-in streak | Every schedule | Group | Optional; independent threshold; compact illustrated count |
| Cumulative check-ins | Every schedule | Personal/group | Optional; counter/calendar, explicit reporting window |
| Completion action | Complete | Personal contribution | Required per goal; clear status; recurring calendar is a recommended supporting widget |
| Add progress action | Add | Personal contribution | Required per goal; progress bar/count where target exists; single-tap or quantity entry as appropriate |
| Update measurement action | Update | Personal | Required per goal; current value, target, entry; detailed trend is supporting |
| Personal target progress | Individual expectation | Personal | Built-in basic status; optional richer history visualization, no duplicate tile default |
| Personal goal streak | Recurring individual goal with meaningful success condition | Personal | Optional; no one-time streak |
| Group goal streak | Recurring shared goal with meaningful success condition | Group | Optional; individual threshold or collective target per §5 |
| Cumulative goal accomplishments | Complete/Add | Personal/group (shared only for group) | Optional; count, calendar, harvest, or amount |
| Combined individual attainment | Shared individual Complete/Add | Group | Optional; capped percentage + members meeting target; avoid duplicate counter |
| Members meeting targets | Shared individual goals, including Update | Group | Optional; named detail + summary |
| Linked sprint milestone | Active linked campaign on compatible shared Complete/Add | Group | Required campaign status; no new logging interaction |
| Collective milestone | Collective or Both, Complete/Add | Group | Required basic target progress; optional expanded illustrated display |
| Completion calendar | Recurring Complete | Personal | Recommended; distinct completion dates |
| Individual contribution breakdown | Collective or Both, Complete/Add; linked sprint | Group | Recommended for ordinary collective targets; optional for linked sprint; no invented quota |
| Measurement history | Update | Personal | Recommended detailed line chart; no aggregate measurement trend by default |
| Independent campaign milestone | Independent one-time goal | Group | Required campaign status alongside its own primary interaction |
| Community discussion | Every group | Group | Required section, not a selectable tracker |

Group-only metrics are unavailable for independent personal goals. Check-in-only groups have no goal widget gallery until a goal is created. Do not create a duplicate goal for routine check-ins or label a check-in streak as a goal streak. If a distinct reading goal happens to produce same counts today, it remains a separate source of truth and may diverge tomorrow. The approved defaults below apply when a configuration is first created. Supporting widgets are always optional, even when preselected. No need to select a gallery item to make a goal usable. Preview must show actual widget shape with sample data labeled as preview; previews cannot mutate real records.

### Approved default widget selection table

| Configuration | Required / automatically generated | Preselected supporting widgets |
|---|---|---|
| Check-in | Check-in interaction and own status | Current member participation |
| Complete | Completion interaction and status | Completion calendar for recurring goals; none for one-time |
| Add | Contribution interaction and target progress | Collective accomplishments for shared goals; none for independent personal goals |
| Update | Measurement interaction and current value | Measurement history graph |
| Collective target (including Both) | Milestone progress | Individual contribution breakdown |
| Linked campaign | Campaign progress, connected to existing source interaction | None necessary |
| Independent campaign | Own interaction and campaign progress | Applicable method-specific supporting visualization from the rows above |

Apply compatible defaults for applicable rows without duplicating the same widget. Linked campaigns do not add a second logging action or change the source goal's chosen widgets. Every streak starts deselected, including personal and group check-in streaks and personal and group goal streaks. Other compatible supporting widgets are available but not preselected. Defaults are initial selections, not forced settings; respect explicit user selections on subsequent edits. If supporting widgets are all deselected, primary interactions and basic status/progress remain. Threshold controls are revealed only for selected membership-based group streaks. The gallery uses graphical multiselect tiles, examples, clear selection states, and live previews. Use the same relevant editor for creation, management and permitted member goals.

## 7. Deterministic group page composition

**Agreed:** no freeform builder, no manual widget resizing or arbitrary widget placement. Widgets remain attached to the check-in or goal they describe. Give different interactions distinct visual designs and natural sizes; side by side when space permits, responsive stacking otherwise. Community remains a first-class section even with zero goals. The layout is generated by the app, not chosen from group templates.

| Order / region (approved logical hierarchy) | Always / condition | Contents |
|---|---|---|
| Identity header | Always | Responsive banner, icon, name, description, member context, owner-only management access |
| Accountability region | Always | Primary check-in, status, selected check-in widgets, including identifiable current participation when selected |
| Featured shared objective | If explicitly featured | One goal container; remove from ordinary list to avoid duplication; check-in remains easy to reach |
| Shared objectives | If any | One container per goal in configured order (creation order by default); include nonfeatured campaigns; primary interaction and compatible supporting widgets; shared priorities before personal |
| Personal objectives | If enabled | Own goals and create affordance; relevant goal containers; no incoherent group aggregates |
| Community region | Always | Pinned daily discussion if any, post/reply, accountability responses and discussion content, campaign celebrations; clear current vs historical context |

Approved composition rules (visual mechanics delegated): desktop may use a main column and compact side region for related stats/member status; mobile uses logical reading order, stacking natural widths. No empty placeholder regions for absent goals/widgets; no duplicated primary controls or stats by default. Keep community access visible near accountability (e.g., discussion shortcut), even if many goals exist. Owners may reorder shared goals and feature at most one goal or campaign; feature selection promotes the existing container rather than duplicating it. These are not freeform layout settings. Linked campaigns expose milestone progress without duplicate logging. Independent campaigns expose their own interaction. The personal-goal creation affordance is visible only when permitted. Primary interactions remain accessible even with all supporting widgets disabled. Exact visual layout, overflow and breakpoints belong to visual/technical design, not more product feature brainstorming. Explore seed-to-sprout/harvest interaction, icon library, responsive banners, varied tiles, meaningful microanimations and reduced-motion behavior as required design directions; assets and animation technology are not settled.

Community: members/owners post, reply and encourage; owner can pin daily discussion; written goal responses retain goal context; written check-in responses publish as posts; optional guiding question belongs in a community post, not persistent group config. Campaign completion generates one celebratory entry; ordinary reactions never create posts. A: routine check-ins and all goal progress/goal responses update their own records/widgets without automatically posting; written group check-in responses publish once. Explicit community posts/replies publish normally; written check-in responses publish as attributed standalone posts; replies remain in their original thread. A daily pin automatically expires at the next group-local midnight, retaining the original post. No DM feature, generic chat, or broad community settings in this handoff.

## 8. Acceptance scenarios (expected UX, not repository tests yet)

| Configuration | Generated shape | Expected result / assertion |
|---|---|---|
| Focus Accountability: daily quick; no goals | Accountability + selected check-in metrics + community | Reply qualifies once; no goal widgets or empty goal panel; reaction does not qualify |
| 1% Better: guided daily; question required | Guided check-in + community; optional goals | Goal activity does not bypass required answer; answering earns one credit |
| Seek First: daily Complete, optional response, individual goals, both group streaks | Check-in + reading container with separate check-in and reading stats + discussion | Four check in, three read: 100% check-in / 75% reading; at 100% reading threshold reading streak pending, at 75% threshold satisfied; no reset before close |
| Iron Pumpers: weekly Add 4 workouts/member, daily check-in | Check-in + increment widget + selected group stats | 8/2/3 yields 13 total, 75% combined individual attainment, 1/3 reached; multiple workouts valid |
| Reading campaign: daily Complete + collective 100 readings by deadline | Individual and collective progress in same objective | Each unique completion counts once in each relevant window; completing campaign generates one celebration |
| Personal Growth: personal goals allowed, no shared goals | Accountability + own goals + community | Member creates own Add/Complete/Update goal and optional required response; cannot edit shared settings; no mixed-unit aggregate |
| Savings: one-time Update, increasing target, weekly quick | Check-in + current balance and trend | $450 then $600 displays $600, not $1,050; history keeps both values |
| Study group: selected weekdays, weekly Add study hours | Check-in + contribution widget | Selected-day check-in credit and weekly study target independent; off-day goal logging retained |
| Diet: daily Complete, required goal response, quick check-in | Completion/report + goal streak if selected | Incomplete report can earn credit; missing required response prevents successful goal completion; personal goal streak and check-in streak diverge |
| Unfamiliar case: neighborhood cleanup, collective-only Add bags of litter | Check-in + collective milestone + own contribution + community | No individual quota invented; no incompatible measurement widgets; completion celebrated |
| Running sprint: existing weekly Add miles goal + 50-mile linked campaign | Source action plus separate campaign milestone | A 5-mile log adds 5 to both eligible targets; pre-launch runs excluded; no duplicate interaction or post; one celebration at completion |
| Independent bird challenge: Add sightings + optional text response | Own campaign interaction and progress | Sighting does not add running miles; response stays attached to goal; no image feature required |
| 30-day Complete goal: activates Jan 15, target 30 days (non-leap-year example) | Common cycle Jan 15–Feb 13 inclusive, next Feb 14–Mar 15 | All 30 distinct days possible; no calendar-month reset; duplicate same-day completion does not increment |
| Member joins Friday in weekly group, four existing members all reach target | Immediate goal logging and check-in | New member logs one workout; 17 total workouts if existing members logged 16, expected attainment 4/4; newcomer included next week. |
| Member departs midperiod | Current expectation updates; contributions preserved | Remove departing member from open-period streak numerator and denominator, preserve all actual logged progress and closed streak outcomes. |
| Group created in America/Chicago, member elsewhere | Common group-local period | Both see same active period across their respective device midnights, including daylight-saving transition. |
| Weekly goal created Thursday | Immediate interaction, partial first week | Progress recorded; first full Monday-start week begins streak evaluation. |
| Minimal/maximum gallery selections, mobile/desktop | Same logical group composition | No empty panels, duplicate core actions or user-managed positioning; history persists when supporting widget hidden |
| Default new group (name only) | Default icon/banner, daily quick check-in, current participation, community | No shared/personal goals, no featured objective, no streak preselected; group zone captured automatically. |
| Final widget defaults for recurring Complete, shared Add, and Update | Method-specific primary interactions and respective calendar, group accomplishments, measurement graph | Owner may deselect any supporting widget; no duplicate widgets or loss of activity history. |
| Written guided check-in vs goal response | Attributed check-in post; goal response remains on goal record | Exactly one post for check-in answer; no auto-post for goal response or routine check-in; explicit replies stay in thread. |
| Daily pin and date-only campaign deadline | Group-local date boundaries | Pin expires without deleting post; deadline closes at next local midnight regardless of viewer zone. |
| No eligible members in membership-based streak period | Neutral period | No automatic streak increment or reset; no divide-by-zero. |
| Both individual and collective targets | Individual attainment streak plus separate collective milestone | Collective success alone cannot satisfy individual-attainment streak. Collective-only recurring goal streak uses collective success. |
| Newcomer misses partial first personal goal period | Immediate activity and nonpunitive partial period | Unmet target does not break streak; meeting it may count; first full period has normal evaluation. |
| Independent one-time Complete challenge | One completion per participating member | Repeated completion does not increment; repeated event objectives use Add. |
| Feature one goal or campaign, then clear feature | Promoted existing container, then ordinary ordered placement | No duplicate interaction or visualization; community remains accessible. |

## 9. Freeze record and technical-design boundary

All four decision bundles are approved. Final human approval on 2026-12-03 explicitly covered configuration defaults, default widget selections, deterministic group composition, remaining minor logic rules, and delegation of technical decisions to Claude. No further configuration workshop is required.

| Bundle | Frozen behavior |
|---|---|
| 1. Community publishing | Attributed written group check-in responses publish once; textless check-ins and goal progress/goal responses do not auto-publish; explicit posts/replies publish normally; campaign completion generates one celebration. Daily pins expire at group-local midnight; required goal responses gate successful recording, not incomplete reports. |
| 2. Goal compatibility | Three methods across four timelines; 30-day activation-anchored cycles; Complete/Add support collective targets; Update uses latest measurement and no collective sum; independent individual/collective windows; linked and independent campaigns. Independent one-time Complete is one completion per member. |
| 3. Periods and streaks | Persistent creator time zone, Monday-start weeks, independent expected periods, adjustable membership thresholds (100% default, ceiling), pending until close, preserved history. Joiners contribute immediately, enter group streak expectations next period, and are not penalized for unmet partial personal periods. Departures leave the open-period expectation only. Threshold/target changes apply next period. No eligible members is neutral for membership-based streaks. Date deadlines end on the selected group-local day. Collective-only recurring streaks use collective attainment; Both uses individual attainment for its group goal streak. |
| 4. Defaults and composition | Approved inventory and defaults in §2 and §6, stable conditional regions in §7, optional goal ordering/feature selection, no freeform layout. Graphical selection, progressive disclosure, live previews and multiselect supporting widgets. |

### Delegated design (not additional approved product features)

Claude must inspect the repository and document a technically viable design for persistence, migrations, row-level security, authoritative group-local period calculations, data integrity, corrections to activity, and linked campaign handling if source goals are modified or archived. Propose how existing personal goals behave if permission is revoked, how exact numeric validation/control increments work, and any other concrete edge cases exposed by the repository. Do not silently delete records, change historical expectations, grant access, or rewrite the frozen product rules. If a material behavior is not covered here, identify it and recommend a bounded resolution for human approval during technical design; do not reopen the configuration workshop by default.

Final UI copy, icon/banner assets and upload/crop controls, animation technology, breakpoints, precise visual arrangement and historical navigation remain design work. Notifications, moderation expansion, onboarding, absences and other future functionality remain outside this handoff unless an essential dependency is identified. Keep deferred ideas in `04`. Essential authorization, privacy and correctness are not deferred.

## 10. Claude handoff instructions

Read this file, `00-redesign-workflow.md`, `05`, `06`, and product rationale as needed. Inspect the actual repository before proposing architecture. Produce a technical design for the configuration/editor and deterministic group participation composition: actual components/routes/files, configuration validation/dependencies, persisted activity/expectations, permissions and data access, migration/history implications, widget registry/compatibility or equivalent appropriate mechanism, responsive rendering and preview, test scenarios and implementation increments. Identify concrete blockers or unresolved material choices; do not invent existing capabilities or replace agreed UX with a simpler substitute without approval. The product behavior here is approved for technical planning. Any new material product decision or departure from these requirements requires human approval; do not treat an exploratory example as a fixed screen. Present technical design and obtain approval before editing code. Implement and verify in approved increments.
