# Prototype reference

[Original Daily Bread demo](https://chatgpt.com/share/6ad3bc51-04bc-83ea-86df-3d5e6518d7ec)

David's source export, `Daily-Bread-VS-Code.zip`, contains the original design references under `daily-bread-demo/reference/`. The design-system image (`original-design-system.png`) shows Today-first and community-first home options. The UX collage (`original-ux-collage.png`) includes desktop and phone views of the group check-in. The working demo opens on Today and stores sample activity in the browser.

The ZIP also contains `reference/approved-prayer-board.html` and a working
`/prayers` route using `components/daily-bread/prayer-board.tsx`. It includes
colored notes with full requests, group filters, one prayer count per person,
author updates, answered requests, and a movable overview map. Its sample
sharing and roles are stored locally in the browser. The proposed group board
uses these interactions as a reference and applies access rules in Supabase.
[Prayer board proposal](parallel-backlog.md#proposed-group-prayer-board)

The Today screen tracks reading, prayer, group check-in, and reflection.
It has manual completion controls and can also record progress from
actions elsewhere in the demo. The Challenges screen shows 28 days of
history and counts completed days since joining a challenge.
[Today and progress proposal](parallel-backlog.md#proposed-next-feature)

## Using the prototype in a feature PR

For a screen with a prototype counterpart, Chris can point to the relevant panel and name the action a member should be able to finish. A phone and desktop comparison fits into the existing DB-12 review. Describe any intentional difference in the PR so the reviewer knows which behavior to test.

For the group-page redesign, use the community check-in panel. It gives the current question and submit action priority over recent activity. The prototype uses cream surfaces (`#f8f7f2`), forest-green primary buttons (`#345743`), and Georgia headings. Chris can apply those choices through the MUI theme. With a fixture account, open an invite while signed out, sign in, and join. Verify that the app opens the joined group and that a new post appears in its history. Repeat keyboard navigation and the narrow-screen check using the existing DB-08 and DB-12 work. [Redesign review](https://github.com/DavidRuffalo/Daily-Bread/pull/29#pullrequestreview-6157446228)

For a value that depends on more than one person, David and Chris should agree what each number means before wiring up the UI. The mockup's “3/8 checked in today” counts people. A member posting two ad hoc updates has written two posts and is still one person. A test with two groups, including one with no activity, should keep each group's totals separate. Only show a total when the data source covers the whole count.

The demo offers daily, weekly, and one-time forms and calculates its week in the browser. For DB-14, Chris can reuse the open and submitted views with fixtures. For DB-13 and DB-15, David uses the saved group time zone and PostgreSQL to resolve the weekly period. Test two members in different browser zones at the same instant near Monday midnight. Both should see the same group period. [Weekly check-in rules](weekly-check-in-rules.md)

The two home options leave a product choice for David and Chris when home navigation comes up for review. Scripture, prayer, and journaling in the Today view give context for that discussion. Track any decision to build those flows in the shared backlog. [Parallel backlog](parallel-backlog.md)
