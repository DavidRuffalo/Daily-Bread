# Daily Bread — Benched and future ideas

**Status:** Living backlog; not authorization to implement. This supplements `03-goals-and-check-ins-working-notes.md`. Preserve these ideas for later triage rather than adding them to the current configuration specification by default.

## Explicitly parked for now

| Idea | Intended benefit | Future design considerations |
|---|---|---|
| Planned absences / vacation | Allow members to temporarily suspend expectations without discouraging them or falsely awarding credit. | Date range, owner approval versus self-service permissions, visible away status, whether to pause goals and check-ins separately, partial periods, streaks and aggregate denominators. |
| Configurable check-in time windows | Support commitments such as posting an intention in the morning, rather than merely checking in sometime that day. | Window start/end, encouraging versus enforcing a deadline, daylight saving, late submissions, notification timing, and effects on streaks. |
| Synchronized versus local-time windows | Support groups spread across time zones. | Synchronized mode: define a window in a named group time zone and show equivalent local times to each member. Local-time mode: apply the same wall-clock window in each participant's own time zone, e.g. before noon wherever they live. Preserve time-zone identifiers and actual timestamps; a fixed UTC offset alone does not handle daylight saving reliably. Local-time periods may complicate group reporting. Neither mode is required for the current redesign. |
| Collaborative configuration / draft groups | Invite members to help establish expectations before accountability starts. | A simple poll or change request may achieve the intended benefit without a dedicated voting or governance system. Draft activation and initial expectations remain undecided. |

## Connectivity candidates — scope to be triaged

- **Group polls:** General-purpose polls usable for goal proposals, check-in preferences, and other group decisions; do not require a dedicated voting workflow or automatic configuration changes. Park for now; revisit alongside requests.
- **Request a change:** A member can suggest a change to group expectations or configuration directly to the owner. Consider a lightweight request rather than formal governance. Important to the product vision; implementation priority remains open.
- **Optional profile contact fields:** Let members voluntarily share contact information (e.g., phone number or another contact method) with relevant group members so encouragement can continue outside the app. Design explicit visibility and sharing controls; do not expose contact details publicly or by default. Retain as a connectivity candidate, not a finalized requirement.
- **Goal/check-in-associated post activity:** Preserve the agreed direction of scoped, identifiable community updates and encouragement. This is not an in-house direct messaging or general group-chat system. Exact posting/reply interactions remain to be designed.

## Earlier exploratory ideas to retain

- Recovery after accidentally missing a check-in: cumulative participation, encouraging return messages, possible grace policies without fabricated activity.
- Supporter participation and notifications for people who encourage others but do not necessarily share their obligations.
- Campaigns and temporary challenges; drag-and-drop widget organization and live configuration previews remain exploratory, not necessarily deferred.
- Prayer boards or communities beyond groups; interactive wheat-field branding/animation and other visual polish experiments.

## Triage rule

Revisit after the core configuration inventory, dependency tree, logic tables, scenario tests, and UX mockups are sufficiently developed. Separate valuable future features from demo requirements. Do not silently promote a backlog item into implementation scope. The core group check-in mechanism remains required in principle; parking advanced time windows does not remove the need to define ordinary daily/weekly period boundaries.
