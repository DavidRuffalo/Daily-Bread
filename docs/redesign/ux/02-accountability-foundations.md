# Daily Bread — Accountability foundations

**Status:** Agreed core concepts, with specific mechanics and configuration still open.  
**Scope:** Participation, goals, check-ins, community activity, progress presentation, and historical context. This is not a database schema or implementation plan.

## 1. Distinguish goals from check-ins

A **goal** is what someone is trying to accomplish. A **check-in** is an intentional act of communicating their progress or situation within the context of that goal. A check-in may indicate successful completion, an incomplete goal, or a struggle; in some groups, the act of checking in may itself satisfy the goal.

Track and communicate two distinct outcomes:

- **Accountability participation:** Did the person show up and communicate honestly?
- **Goal accomplishment:** Did the person achieve the intended objective, or what progress did they report toward it?

A missed goal is acceptable and should not discourage an honest check-in. Missing the check-in is more contrary to the purpose of accountability. The system should encourage members to communicate even when their goal was not achieved, without pretending the goal was completed. Avoid shaming or punitive messaging for either outcome.

Illustration for a daily Scripture goal:

| Member behavior | Check-in state | Goal state |
| --- | --- | --- |
| Reports finishing the reading | Participated | Reported complete |
| Reports not reading and asks for encouragement | Participated | Reported incomplete |
| Has not communicated | Not checked in | Unknown, not automatically failed |

Completion and participation should both be visually understandable. The latter two states must not be conflated.

Daily communication is a natural pattern for many accountability groups, but different purposes may need weekly, other recurring, or as-needed check-ins. The relationship between goal timing and communication timing will be designed next; daily is not a universal requirement.

## 2. Integrate community into the objective

Community interaction should be part of the accountability experience rather than a detached, generic group chat or unrelated feed. A goal's progress, check-ins, reflections, and opportunities for encouragement should reinforce one another. Members should be able to see who is participating and naturally reach out when someone is struggling.

Present activity in its relevant time context. A daily reading objective should prioritize today's check-ins and clearly indicate when nobody has checked in yet; yesterday's updates should not imply today's participation. A weekly objective can retain relevant activity throughout its current week. Earlier history should remain accessible. Exact layouts, history navigation, update behavior, and interaction types are open.

Member attribution is an important part of the experience. The latest discussion favors identifiable community contributions rather than anonymous accountability. Do not treat a prior suggestion to hide contributors as an approved anonymity feature. Aggregate visualizations can emphasize the group's effort without requiring ranked individuals. The exact display controls, access permissions, and privacy behavior have not been finalized.

## 3. Motivation and visualization

Prefer cumulative goal achievement and collective progress over fragile goal-completion streaks or competitive rankings. Failing to accomplish a goal once should not visually erase prior effort. Both goal accomplishment and check-in participation should have meaningful graphical representations.

- A check-in streak may be useful to encourage consistent communication; it must not be confused with an accomplishment streak.
- Cumulative check-ins should also be a possible presentation, rather than requiring streaks.
- Group owners should have meaningful options for how progress is presented. Favor sensible defaults and avoid unnecessary discouragement or pressure to misreport.
- Monthly reports or calendar-style summaries are promising: e.g., 28 of 31 days with group participation, cumulative readings completed, or other relevant metrics. The exact definition of a qualifying group day, denominators, reporting windows, and whether a streak is personal or collective are not yet agreed. The example is illustrative, not an approved formula.
- Goal-completion streaks and leaderboards are not approved requirements; reconsider only if a demonstrated use case justifies them. Even a collective streak can pressure a single member to misreport to avoid breaking it for everyone.

## 4. Configuration and history

Owners should be able to tailor groups to different purposes, and the experience should guide them toward coherent configurations rather than expose unlimited independent settings. Avoid forcing creators to translate their goals into rigid check-in templates or turning the app into a form builder. Configurable, purpose-driven visual widgets are agreed in principle; the exact library, placement, interactions, and configuration model remain open.

Preserve meaningful accountability history independently of the widgets currently enabled. Turning off a visualization should not delete underlying check-ins or accomplishments. Enabling another compatible visualization should be able to use existing relevant information when available. This means retaining appropriate facts about actual participation, not indiscriminately collecting unnecessary personal information.

Changing presentation is different from changing the definition of a goal. Older responses should retain their historical meaning; do not silently reinterpret them under substantially changed objectives or schedules. The detailed behavior for changes, data model, privacy, and retention must be designed and reviewed later.

## 5. Open questions for the next discussions

- Anatomy of a goal: its purpose, success condition, expected participants, check-in cadence, completion cadence or target, and what members communicate.
- Multiple ongoing goals and possible finite group campaigns: how to structure them without clutter or overlapping responsibilities. Both are promising but not yet approved feature specifications.
- How a check-in relates to one or more goals, whether multiple updates within a period are allowed, and how to handle flexible or non-recurring objectives.
- Which metrics and widgets suit a goal, what data they depend on, whether a widget can be interactive, and how to organize placement. Live preview and drag-and-drop are exploratory ideas, not requirements.
- Personal versus collective tracking, definitions of group success and check-in streaks, monthly reporting, and member-versus-owner customization controls.
- Supporters who are not expected to complete goals, notifications, and how people request or offer encouragement. Specific features and permissions are open.

The next step is to workshop the owner-facing goal configuration experience using realistic group scenarios before establishing a detailed UX specification. Claude should not implement the concepts in this document without the codebase-aware planning and approval process in `00-redesign-workflow.md`.
