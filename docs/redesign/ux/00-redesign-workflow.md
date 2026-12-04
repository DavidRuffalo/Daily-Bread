# Daily Bread — Redesign workflow

**Status:** Working agreement for the redesign process.  
**Audience:** Project teammates, ChatGPT (UX discussion), and Claude (repository-aware planning and implementation).

## Purpose and scope

Daily Bread is a UX class project whose final deliverables are a demonstration video and written document, rather than the source code itself. Prioritize a coherent user story, meaningful interactions, visual polish, and a convincing demonstration. Avoid spending disproportionate time on uncommon edge cases or infrastructure that does not improve the demonstrated experience. This is not a reason to ignore essential access controls, privacy, or correctness.

The redesign is incremental. The original redesign notes are a backlog of observations and ideas, not a blanket implementation request. A proposed idea, example, or mockup is not an approved requirement unless explicitly agreed upon. Keep unresolved questions and exploratory ideas visible.

## Phase 1 — Product and UX design (human + ChatGPT)

- Discuss one meaningful design problem at a time, using current screenshots, behavior descriptions, and course UX principles when available.
- Identify the underlying user problem before proposing layouts or features. Clarify ambiguous wording and use realistic example groups to test designs.
- Capture agreed intent in Markdown documents. Separate decisions from examples, proposals, unresolved questions, and deferred work.
- Do not prescribe repository architecture without codebase context. The UX documents establish the desired experience, not a file-by-file implementation.

## Phase 2 — Codebase-aware technical design (human + Claude)

**Do not start implementing merely because these documents have been supplied.** First read the relevant UX documents, inspect the actual repository, clarify material ambiguities, and create a technical design document for the agreed feature or increment. Codebase investigation and technical design are one phase.

For each substantive increment, the technical document should explain:

1. The relevant approved UX decisions, desired user flow, and scope exclusions.
2. Current behavior and implementation, citing actual repository paths and relevant components, functions, routes, and data structures.
3. Proposed changes to those files and responsibilities; identify additions, removals, and reuse, with enough specificity to guide implementation.
4. Data model, state, authorization, and migration implications where applicable, including how existing data and behavior will be preserved.
5. The implementation sequence, dependencies, key user-visible states, and how to verify the intended experience.
6. Remaining questions, concrete blockers, and any proposed deviations requiring human approval.

Scale the document to the feature: a minor typography change should not require the same detail as a group configuration overhaul. Do not invent file paths, assume existing capabilities, or quietly settle consequential UX questions. If several increments are needed, plan them separately rather than attempting the entire redesign in one pass.

### Handling implementation difficulty

Treat approved UX intent as the target. Do not dilute it merely because a feature sounds difficult or because a simpler implementation exists. Prefer investigating and attempting the agreed approach. Raise concrete architectural conflicts, security issues, or actual implementation blockers when discovered. Avoid speculative pushback; let the human decide whether to change scope. Material departures from the intended design require approval.

**Approval gate:** Present the technical design for human review before implementing that increment. A request to create design documents is not authorization to implement.

## Phase 3 — Incremental implementation and verification (Claude + human)

- Implement only the approved increment, following its technical design. Avoid unrelated refactors and unapproved feature expansion.
- Verify the changed behavior and relevant existing flows. Explain what was implemented, what was tested, what remains, and any deviations or blockers.
- The human reviews the running application and verifies the intended UX before moving to the next increment. Revise the design or implementation as necessary.

## Suggested organization

These initial files can live at the root of the user's redesign folder. As work grows, keep UX decisions and Claude's technical designs clearly distinguishable (for example, `ux-designs/` and `technical-designs/`). These folder names are suggestions, not repository requirements.

Read alongside `01-product-direction.md` and `02-accountability-foundations.md`. Neither file authorizes implementation or resolves the open configuration questions.
