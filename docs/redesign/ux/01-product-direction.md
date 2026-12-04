# Daily Bread — Product direction and UX principles

**Status:** Agreed foundational direction; not a final visual or technical specification.  
**Context:** Collaborative redesign discussions through December 2, 2026.

## Product vision

Daily Bread is a faith-inspired social accountability platform that helps small groups build discipline, maintain transparency, encourage one another, and pursue meaningful goals together. Its inspiration comes from the teammates' experiences with Christian accountability groups, including Scripture reading, fitness, and supporting one another through struggles. The product should be universally applicable: a group need not be religious, and Scripture or religious imagery need not appear throughout every group.

The motivating problem is that ordinary group messages are easy to forget and do not naturally visualize consistency or progress. Daily Bread should improve on that experience by combining intentional check-ins, meaningful progress visualization, and interpersonal accountability. It should not become merely a habit tracker, a group chat, or a Google Forms clone.

## Core user story

A person wants to pursue a meaningful objective with one or a few trusted people. They open their group, understand what is expected of them now, see how the group is doing, communicate honestly about their own progress, and encourage or receive encouragement from others. Returning should feel worthwhile even on a day when they have not accomplished the goal.

## Agreed experience principles

- **Connectivity and purpose first.** The human relationships and the shared objective are the product's center. Sharp visuals and interactive tracking should reinforce that purpose rather than replace it.
- **Cooperation over competition by default.** Celebrate accumulated effort and honest participation; avoid making missed goals feel like an erased achievement or encouraging users to misrepresent their progress. See the accountability foundations document for the distinction between checking in and completing a goal.
- **Guided flexibility.** Owners should be able to configure groups to fit varied real-world needs. Organize settings around the user's purpose rather than forcing them to understand technical tracker categories or select a rigid template. Make sensible configurations easy, without trying to make every awkward configuration impossible.
- **Visual identity with intentional hierarchy.** Move beyond generic, repeated cards and outdated-feeling typography. Shared component behavior should be consistent, but pages should have distinct purposes and layouts. The final branding, type, colors, and assets are not yet decided.
- **Demo-first prioritization.** Invest in meaningful user-facing flows and polish. Do not automatically reject a compelling experience on the basis of speculative engineering difficulty; avoid unnecessary complexity that does not serve the user story.
- **Clear separation of participation and administration.** Owners and members share the same core participation experience. Owners have separate, authorized management access. Move creation out of the existing name-only inline card into a dedicated experience; management should also have a dedicated experience. Creation and management may share configuration components where appropriate, but their exact layouts and technical structure are open.

## Recurring design scenarios

These are realistic examples for discussing configuration and preparing demo data, not four fixed group templates or separate implementations.

| Group | Purpose | Illustrative use cases |
| --- | --- | --- |
| Seek First | Spiritual discipline and mutual encouragement | Daily Scripture reading, reflections, shared participation, weekly verse memorization as a possible additional objective |
| Iron Pumpers | Weightlifting community | Workout progress, encouragement, fitness consistency |
| Financial Accountability | Saving and financial discipline | Savings goals, progress updates, discussions about decisions, possibly weekly check-ins |
| Focus Accountability | Support for focus and procrastination | Flexible updates and requests for encouragement, possibly no fixed completion target |

## Broader redesign backlog (not approved specifications)

The initial screenshots and notes raised concerns about the landing page and group cards, redundant sidebar navigation, visually generic authentication screens, inconsistent validation and account feedback, and a settings page with weak hierarchy. They also identified a possible post-sign-in routing bug. These need focused discussions and, where appropriate, repository verification. Do not implement them based on this overview alone.

Other exploratory ideas include dark mode, communities or prayer boards, group supporters who are not required to check in, notifications, interactive wheat artwork, and more elaborate group presentation. They are not committed features. Course-specific UX principles and the exact demonstration scope remain to be reviewed.

See `02-accountability-foundations.md` for the current core experience decisions and unresolved questions. See `00-redesign-workflow.md` for the required planning and approval process.
