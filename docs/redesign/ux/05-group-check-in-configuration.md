# 05 — Group check-in configuration

Status: Working UX specification. Records agreed direction and proposed details; not authorization to implement. Claude must inspect the codebase, produce a technical design, and obtain human approval before implementation.

## Purpose

Every active group has a recurring accountability expectation. A check-in is an intentional interaction satisfying that expectation for the current period. Goal completion and check-in participation are separate; honest participation is valuable even without goal achievement.

## Configuration inventory

| Setting | Available values | Default | Disclosure and behavior |
| --- | --- | --- | --- |
| Check-in schedule | Daily; weekly; selected weekdays | Daily | Always shown. Selected weekdays reveals an interactive week selector; at least one day must be selected. |
| Check-in experience | Quick; guided | Quick | Always shown. Offer visual previews rather than technical form controls. |
| Required question | Owner-defined text | None | Only shown in guided mode. A meaningful question must be configured before guided mode is activated. |

There is no accountability-enabled toggle, no independent goal-activity-qualifies toggle, no persistent optional guiding-question setting, and no separate check-in instructions setting. Optional prompts belong in community posts. For the demo, use local time rather than exposing a group time zone setting. Cross-time-zone period consistency is deferred; the precise time basis for shared period identifiers must be established in technical design, not inferred as an approved architecture.

## Dependency tree

```text
Active group (check-ins always present)
  Schedule (daily by default)
    Daily -> one expected check-in each day
    Weekly -> one expected check-in each week
    Selected weekdays -> choose one or more days
  Check-in experience (quick by default)
    Quick -> direct action; optional community update
    Guided -> required question -> response required
  Preview member experience
```

This is a dependency model, not a mandated wizard or screen order.

## Qualification logic

| Intentional action within the relevant period | Quick | Guided |
| --- | --- | --- |
| Open group / read activity | No | No |
| Complete direct check-in action | Yes | Only after satisfying the required response |
| Record goal progress or completion | Yes | Not by itself |
| Publish a community post or reply | Yes | Not by itself |
| Submit response to the required question | Yes, if submitted as ordinary qualifying participation | Yes |
| Like or react to a post | No | No |

Count at most one group check-in credit per member per period. Additional posts, replies and goal updates remain meaningful activity but do not multiply check-in credit. Record goal activity independently even if guided check-in requirements remain unmet. Make outstanding required responses evident to members. Do not treat absence of a check-in as proof of goal failure. Preserve historical participation and original expectations when settings change.

## Interaction and appearance

- Prefer an interactive calendar, visual mode selection and live member preview over generic settings forms. Weekly means one check-in during the week, not one check-in every day; selected weekdays are individually expected days.
- The primary check-in interaction should be distinctive, responsive and rewarding. Explore seed/sprout growth feedback and a communal harvest visualization as part of visual identity. Provide accessible labels and reduced-motion alternatives. These are required design explorations; no final animation is selected.
- Keep current-period activity primary. Prior periods should remain accessible without being confused with current participation.
- Community posts and replies support accountability. Explore daily pinned discussion posts and a check-in action that brings the member to the relevant discussion. A member should also be able to share an update when there is no pinned prompt.
- Prefer identifiable participation, cumulative achievement and optional check-in streaks; do not conflate goal success and check-in consistency.

## Scenario checks

| Group | Schedule | Mode | Expected experience |
| --- | --- | --- | --- |
| Seek First | Daily | Quick | Direct check-in, Scripture progress, or a post/reply qualifies; optional discussion through posts. |
| 1% Better Every Day | Daily | Guided | Respond to the intention question; recording unrelated personal progress does not bypass it. |
| Financial Accountability | Weekly | Quick or guided | One qualifying check-in per week, independent of the goal evaluation period. |
| Study Accountability | Selected weekdays | Quick | Visual weekday selector; expected participation on selected days. |
| Focus Accountability | Daily | Quick | Recurring community presence, even without measurable goals. |

## Remaining decisions and technical questions

- Whether required guided responses also form a shared discussion thread (preferred exploration, not decided).
- Exact week start, period boundaries and handling of off-schedule participation and schedule changes.
- How local time works across devices and members; demo assumes a common local-time environment, not robust international scheduling.
- Exact feed layout, pinned-post behavior, editing, streak/group aggregate calculations and widget placement.
- Planned absences, grace mechanisms, notifications, time-of-day windows and international scheduling remain future explorations; see the benched ideas document.

Do not promote unresolved items into implementation requirements without review.
