# Daily Bread — Goals and check-ins: working design notes

**Status:** Incremental UX workshop record. Not a finalized configuration specification or authorization to implement. Read alongside `00-redesign-workflow.md` and `02-accountability-foundations.md`. The newer directions below refine the earlier open questions; the proposed mechanics and exploratory ideas still require review.

## 1. Established direction since the foundational documents

- Every group should have a shared accountability mechanism. The group owner establishes a common check-in rhythm; daily is a natural default, but weekly and other appropriate schedules should be considered. Whether an as-needed mode is sufficient remains open.
- Checking in is intentional engagement with the group's configured commitment, not simply opening its page. Goal completion and accountability participation are distinct. An honest report of incomplete progress can satisfy accountability.
- Shared measurable goals are optional. A community may exist primarily to check in while its members pursue different objectives. Shared objectives should receive visual priority where present.
- Shared goals default to a common expectation. Owners should be able to permit personalized numerical targets. Independently defined personal goals may coexist with shared goals when the owner enables them. Reusing the goal editor for owner-defined and member-defined objectives is a preferred direction; the exact editor and permissions remain open.
- The shared check-in cadence and a goal's evaluation period are separate: a daily check-in can accompany a weekly workout target or a monthly savings target. A campaign is a possible finite objective, not a synonym for an evaluation period.
- Recognize individual goal progress independently and favor cumulative achievement over fragile goal-completion streaks. Check-in streaks and cumulative check-in counts are both useful possible visualizations. Retain identifiable contributions to encourage people to support one another.
- Preserve actual activity and historical expectations independently of current visualization settings. Record activity in its user, group and goal context. Aggregate group statistics from relevant records where appropriate; this is a conceptual direction, not a Supabase schema or a decision about stored versus derived statistics.

## 2. Latest check-in direction

Owners should be able to configure the commitment that counts as a check-in. A basic acknowledgment is sufficient for some groups; others benefit from a required response to a meaningful prompt. Do not universally mandate a written reflection. The check-in mechanism should be present by default, with a strong preference that it cannot be disabled for active groups. A draft group is a separate exploratory case.

Goal recording should count toward a group check-in by default, **unless it does not satisfy a configured required check-in action**. For instance, recording a personal workout must not bypass the 1% Better group's required morning prompt about today's intended improvement. A goal update still records progress even when check-in credit is not awarded. Make any remaining requirement obvious to the member.

### Illustrative initial logic table (not complete or approved for implementation)

| Action | Basic intentional check-in | Required group response | Goal activity recorded? |
|---|---|---|---|
| Visit group page | No credit | No credit | No |
| Explicit check-in acknowledgment | Credit | No credit by itself | No |
| Record goal progress or completion | Credit | No credit unless required action also satisfied | Yes |
| Submit qualifying response to group prompt | Credit | Credit | Only if also reporting goal progress |

Proposed accounting: at most one member-level group check-in credit per expected period; additional goal updates and contributions remain independently recorded. Exact counting, edits, corrections, eligible membership, and handling of required actions beyond text remain unresolved. Avoid automatically treating a missed check-in as proof of goal failure.

## 3. Configuration design work still required

The owner-facing configuration is not yet specified. Avoid rigid group templates that make users translate their real-world intent into unfamiliar categories; also avoid overwhelming users with every possible capability. Use progressive disclosure, contextual examples and previews, coherent defaults, and clear dependencies. Organize widgets around what they communicate and the data they need, rather than independently configurable settings that can contradict their source goals.

Before authorizing implementation, develop:

1. A conceptual inventory of group, goal, check-in, member and widget settings, including who controls each.
2. A dependency tree showing what becomes relevant after each decision; this is a design model, not necessarily a wizard or navigation tree.
3. A logic table for settings: purpose, default, visibility condition, prerequisites, permitted values, resulting behavior, incompatible options, and consequences of edits. Explicitly identify any remaining unknowns.
4. Representative end-to-end user scenarios, including unfamiliar combinations and cases outside the team's original groups. Test whether someone can express their own objective naturally, not merely reproduce our example configurations.
5. A widget compatibility and layout model that keeps shared accountability prominent, prioritizes shared objectives, and gives personal goals appropriate space without clutter.

Still open: the precise goal capability model; personal frequencies and units; group-level versus goal-level settings; exact streak/aggregate formulas; handling multiple objectives and incompatible measures; historical target changes; supporters; group time boundaries; and configurable check-in actions, timing, and forgiveness policies. Do not treat these as settled requirements.

## 4. Exploratory product backlog — not implementation commitments

| Idea | User problem / benefit | Important questions |
|---|---|---|
| Vacation or planned absence | Members can be away without losing motivation or being treated as disengaged | Request versus self-service permissions, planned dates, visible absence status, check-ins versus goal expectations, denominators, streak behavior |
| Recovery after missed check-ins | An accidental lapse should not make someone give up | Cumulative counts, supportive return messaging, possible grace policy; avoid silently fabricating participation |
| Collaborative group setup | The community can agree on expectations rather than being forced into poorly suited settings | Draft group versus active group, invitations, proposals, votes, owner authority, activation and default check-in |
| Request a configuration change | Members can tell the owner an expectation or layout is not working | Lightweight request and owner response versus a full governance workflow; effective dates and historical meaning |
| Optional voting | Members can express preferences about proposed goals and check-ins | Advisory versus binding results, who can vote, and what happens after a decision |
| Campaigns and temporary challenges | A group can pursue additional objectives without disrupting its enduring purpose | Dates, shared/personal participation and visual hierarchy |

These are candidates for later triage against demo value, coherence, dependency cost, and actual implementation effort. No priority or required implementation scope has been assigned here. A possible draft-group workflow should not imply active groups can disable accountability; that relationship is a design question.

## 5. Next workshop focus

First define the minimum and optional check-in capabilities and their dependencies. Then work through the goal configuration model and broader group settings, testing the decision tree against varied scenarios. Do not finalize visual layouts or ask Claude to implement until the relevant configuration behavior is clear and the repository-aware technical design has been reviewed.
