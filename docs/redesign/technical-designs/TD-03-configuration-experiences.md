# TD-03 — Configuration, creation, and management

**Status:** Approved 2026-12-03.
**Specification:** the frozen [07](../ux/07-configuration-logic-and-group-composition.md) §2, §4, §6.
**Depends on:** [TD-04](TD-04-group-composition-and-widgets.md) (components, previews, data layer). Backend contracts: TD-01 §6 and §15.

## 1. Experiences

| Experience | Route | Content |
|---|---|---|
| Create a group | `/groups/new` | "Studio": section cards beside a live preview of the whole group page |
| Manage a group | `/groups/:groupId/manage` | The same section editors, saved one at a time, plus goal list, invites, members |
| Add or edit a shared goal or campaign | `/groups/:groupId/goals/new`, `…/:goalId/edit` | `GoalEditor` with a live goal preview |
| Add or edit a personal goal | Same routes, `?scope=personal` | The same `GoalEditor`, reduced (§5) |

**Layout.** From 900 px the editor is left and the preview sticks to the right. Below that, an "Edit / Preview" switch keeps both states mounted.

**Not a wizard.** All sections are reachable in any order. A new group needs only a name; every other section shows its default as already chosen (scenario 19). After creation the owner lands on the group page with an invite prompt.

## 2. Files

```text
src/pages/            CreateGroupPage.tsx  ManageGroupPage.tsx  GoalEditorPage.tsx
src/components/config/
  StudioLayout.tsx  PreviewPane.tsx  Reveal.tsx  SaveBar.tsx  ProblemList.tsx
  TileGroup.tsx  Tile.tsx  WidgetGallery.tsx  ThresholdControl.tsx
  IdentitySection.tsx  IconPicker.tsx  BannerPicker.tsx
  CheckInSection.tsx  WeekdayPicker.tsx
  GoalsSection.tsx  GoalList.tsx  PersonalGoalsSection.tsx  ArchivedGoals.tsx
  goal/ GoalEditor.tsx  MethodTiles.tsx  RhythmTiles.tsx  ParticipationTiles.tsx
        TargetFields.tsx  ResponseFields.tsx  SourcePicker.tsx  LockedSummary.tsx
src/lib/config/       draft.ts  compatibility.ts  defaults.ts  serialize.ts  problems.ts
src/hooks/            useCreateDraft.ts  useGroupConfig.ts  useServerValidation.ts
src/lib/identity.ts   icon and banner keys
src/assets/banners/   bundled SVG banners
```

## 3. Selection controls

Choices are graphical tiles, not dropdowns. `TileGroup` renders native radios (single) or checkboxes (multiple). Each `Tile` has an illustration, a short title, one example line, and a visible selected mark. Text inputs remain only for names, questions, units, and numbers.

| Setting | Control |
|---|---|
| Icon, banner | Picture grids; banner crop by dragging or a labelled slider (`banner_focus_y`) |
| Schedule | Three calendar-shaped tiles; "Selected days" reveals seven day toggles (bit 0 is Monday), at least one |
| Mode | Quick and guided tiles, each showing its member card |
| Method | "Mark it done", "Build up a total", "Track a changing value", with examples (read, run miles, savings) |
| Rhythm | Daily, weekly, every 30 days, one-time |
| Direction | Up and down arrow tiles |
| Participation | "Each person", "Together", "Both" |
| Response | None, optional, required |
| Widgets | `WidgetGallery`: multiselect tiles that render the real widget with sample data |
| Threshold | Slider 1–100 with 50, 75, 100 presets, always stating "at least N of M members" (M is the member count, or a sample of 4 while creating) |
| Counts (weekly, 30-day) | Stepper |

Labels and illustrations are provisional copy, wrapped in `Placeholder` until agreed.

## 4. Progressive disclosure

`Reveal` shows a dependent field when its condition holds, moves nothing else, and keeps focus where the person is. Hidden values stay in the draft, so switching back restores them; `serialize` omits them.

| Field | Shown when | Default |
|---|---|---|
| Weekdays | Schedule is selected days | None |
| Question | Guided | Empty, required |
| Check-in threshold | Group check-in streak selected | 100 |
| Method fields | A method is chosen | No method preselected |
| Unit | Add or update | Required |
| Direction | Update | Required |
| Rhythm | Method chosen and participation is not "Together" | Daily for complete, weekly for add, one-time for update, until the person picks |
| Individual target | Individual expectation, except daily or one-time complete (fixed at 1) | Required |
| Participation | Shared goal; complete or add | Each person |
| Personalized | Individual expectation that is add, update, or weekly or 30-day complete | Off |
| Collective target and rhythm | Together or both | Required |
| Deadline | Either rhythm is one-time | None |
| Prompt | Response optional or required | `How did "<name>" go?` shown as placeholder |
| Widgets | Method and rhythm known | 07 §6 defaults |
| Goal threshold | Group goal streak selected with an individual expectation | 100 |

**Widget defaults.** Until the person touches a gallery, selections follow the defaults as the shape changes. After that, their choices persist and only incompatible keys drop, with a short note. Streaks are never preselected.

`compatibility.ts` and `defaults.ts` mirror `private.goal_widget_compatible` and `private.default_goal_widgets`. `supabase/tests/frontend-parity.mjs` runs both implementations over every shape and fails on any difference.

## 5. Goals and campaigns

| Editor variant | Differences |
|---|---|
| Shared goal | All fields |
| Personal goal | No participation, personalization, threshold, or group widgets; states "Everyone in the group can see this. Only you can change it or record on it." |
| Goal sprint (linked) | `SourcePicker` over active shared complete and add goals; target and optional deadline; method and unit shown as inherited. Optional breakdown widget. The tile is disabled with a reason if no source exists |
| Community challenge | Method (complete or add), unit, one collective one-time target, optional deadline and response |

- Personal goals are offered only when `viewer.can_create_personal_goal`. If the permission is later turned off, creators keep editing and archiving existing goals; owners never get controls over them.
- Entry points: Studio and Manage ("Add goal", "Add sprint", "Add challenge"), and "Add your goal" in the personal region.

## 6. State

```ts
type GoalDraft = { id: string; kind: Kind; scope: Scope; sourceGoalId?: string; name: string
  method?: Method; participation: Participation; rhythm?: Rhythm; collectiveRhythm?: Rhythm
  personalized: boolean; unit: string; direction?: Direction; target: string
  groupThreshold: number; collectiveTarget: string; responseMode: ResponseMode
  responsePrompt: string; deadlineDate: string; widgets: WidgetKey[]
  rhythmTouched: boolean; widgetsTouched: boolean }

type GroupDraft = { groupId: string; name: string; description: string; iconKey: string
  bannerKey: string; bannerFocusY: number
  checkIn: { schedule; weekdayMask: number; mode; question: string; groupThreshold: number
             widgets: CheckInWidgetKey[] }
  personalGoalsAllowed: boolean; goals: GoalDraft[]; featuredGoalId: string | null }
```

- `draft.ts` is a pure reducer; numbers stay strings until `serialize`.
- `serialize` produces the configuration document (TD-01 §15.1) or a goal definition (§15.2), and orders each sprint after its source.
- The creation draft persists in `sessionStorage` per user, so a reload keeps it. It is cleared on success or "Discard".

## 7. Validation

| Where | How |
|---|---|
| Inline, immediate | `problems.ts`: required fields, lengths, number bounds (TD-02 §13) |
| Creation studio | `validate_group_config`, debounced; paths such as `goals.1.target` attach to that section and field |
| Single new shared goal | Same RPC with a throwaway name and the goal (and its source for a sprint, whose own problems are ignored) |
| Personal goal, edits | `save_goal` returns the list in `hint` |

The server is authoritative. Submit is never disabled without a visible reason: pressing it focuses the first problem and `ProblemList` summarizes the rest. The browser sends its time zone at creation; no zone setting is shown, and a `time_zone_fallback` shows one notice.

## 8. Saving

| Action | RPC | Behavior |
|---|---|---|
| Create group | `create_group_with_config` | One call. The group id is the draft id; an unchanged retry is safe. If an unconfirmed attempt is followed by edits, first read `get_group_config`: success means it was created, so open Manage with the edits; `42501` means use a new id |
| Load settings | `get_group_config` | Editors show pending values, with the current ones noted |
| Identity, check-in, personal permission | `update_group_settings(expected_revision, patch)` | One section per save. `""` clears the description, `[]` clears widgets |
| Create, edit goal | `save_goal` | Goal id fixed per editor session |
| Reorder, feature | `arrange_goals` | Move buttons and a single star; sends all active shared ids |
| Archive | `archive_goal` | Confirmation explains history is kept; `goal_has_active_sprint` links to the sprint |
| Archived list | `list_archived_goals` (TD-04 §10) | Read-only, opens goal detail |
| Invites, members | Existing components | Unchanged |

**Timing is always stated.**

| Change | Message |
|---|---|
| Schedule, mode, threshold | "Starts *date*" from `pending`; reverting removes it |
| Question, identity, widgets | "Applies now" |
| Recurring target or goal threshold | "Starts *date*" from `pending_targets` |
| One-time target | "Applies now"; `target_locked` explains why not |
| Own personalized target | First applies now; later ones next period |

**History protection.** When `definition.draft` is false, method, participation, rhythms, unit, direction, personalization, and deadline appear as `LockedSummary` chips with "Archive this and start a new goal", which opens a prefilled new draft. Name, response, widgets, and targets stay editable.

**Conflicts.** On `config_changed` or `goal_changed`, reload, keep the person's edits, mark what differs, and ask them to save again. Leaving with unsaved edits asks first.

## 9. Preview

`PreviewPane` renders the TD-04 `GroupPageView` or `GoalContainer` from `lib/preview/sample.ts`. It updates on every draft change, highlights and scrolls to the section being edited, and is interactive with local state only. Incomplete drafts preview what is known and mark the missing part ("Choose how progress is recorded"). Phone and desktop width toggles sit above it.

## 10. Tests

| Test | Covers |
|---|---|
| Unit: reducer, `serialize`, `problems` | Every disclosure row; hidden values restored and omitted; sprint ordering |
| Parity (`frontend-parity.mjs`) | Compatibility and defaults against SQL |
| Fixture check | Each 07 scenario draft serializes to a configuration `validate_group_config` accepts |
| Browser, mocked | Tiles by keyboard, disclosure, default widgets, preview updates with no write requests, conflict and retry handling |
| Browser, local | Default group; full group with goals and sprint; edit with pending dates; personal goal create and revoke |
