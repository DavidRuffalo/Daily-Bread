# Redesign: pages, navigation, and tools

Status: built on `feature/pages-layout` (steps 1–5). Follow-ups are listed under Later.

Today the app is one 400px column. Signed-in screens are stacked or swapped
in place, with no URLs and no navigation. This redesign gives each screen
its own page and adds a shared navigation shell. Features keep working the
same way. It covers DB-10 and the layout parts of issues #18, #19, and #20.

## Pages

| Page | URL | Who |
| --- | --- | --- |
| Sign in | `/sign-in` | Signed out |
| Create account | `/create-account` | Signed out |
| Forgot password | `/forgot-password` | Signed out |
| My groups (home) | `/` | Signed in |
| Group | `/groups/:groupId` | Signed-in members |
| Account | `/account` | Signed in |
| Page not found | any other URL | Anyone |

- **Account** holds the display name, signed-in email, and sign out. Later
  settings (password change, reminders) go here too. It splits into
  Profile and Settings only when there is enough for both.
- **Invites and password reset are not pages.** They keep appearing over
  the current page, as they do now, so existing links keep working.
- Signed out on a signed-in page shows Sign in, then returns to that page.
- A group page doesn't get its own settings page yet. Owner tools stay on
  the group page.

## Navigation

Signed-in pages share one shell:

- **Top bar:** ☰ menu button, logo (placeholder for now), and the current
  page title. **Account menu** at the top right: Account, Sign out.
- **Left drawer:** My groups, then each of your groups by name. Future
  features (message board, prayer board, communities) are added here.
- **Desktop:** the drawer is always visible in a collapsed form, showing
  icons, or initials for groups. ☰ expands it to show labels.
- **Phone:** no collapsed drawer. ☰ slides the drawer in from the left over
  a darkened background. Tapping outside it or choosing a link closes it.

Signed-out pages have no navigation, just the logo above the form.

## Tools

- **Components:** MUI (`@mui/material`, already installed).
- **Icons:** `@mui/icons-material` for general icons (menu, home, groups,
  account, sign out). Import each icon individually, not the whole set.
  The logo and later brand icons go in an assets folder (placeholders for
  now).
- **Styling:** one theme file (`src/theme.ts`) for colors, fonts, and shape,
  plus small per-component tweaks. No second styling system.
- **Page URLs:** React Router. GitHub Pages needs a `404.html` copy of the
  app so reloading a page like `/groups/123` works on the live site.
- **Cleanup:** remove the unused Vite starter files (`App.css`, `index.css`,
  starter logos).

## Page layout

- **Tile cards:** a soft, tinted page background, with content on subtle
  white cards (rounded corners, thin border or very soft shadow). Each
  related piece of content gets its own card.
- **Dashboard feel, not a narrow column.** Signed-in pages use a
  comfortable full width on desktop (beside the drawer), with cards and
  tiles arranged in a grid. Phones get full width with small margins, and
  cards stack into one column. The narrow centered card is only for the
  signed-out screens.
- Each page starts with its title, then its cards.
- **Group page:** separate cards for the check-in form, recent check-ins,
  and the owner's invite tools. (Detailed structure comes in a later
  section.)
- **Account:** one card for the profile, one for account actions.

### My groups (home)

Most people are in one to three groups, so home is a short personal
summary, not a table. Each group is one large card, stacked in a single
column:

```
┌──────────────────────────────────────────┐
│ My groups                 [+ New group]  │
│ ┌──────────────────────────────────────┐ │
│ │ Tuesday Bible Study        Member    │ │
│ │ ✓ You checked in today               │ │
│ │ 4 check-ins this week · last 2h ago  │ │
│ │ [ Check in ]          Open group →   │ │
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘
```

- **Group name** and a role tag (Owner or Member).
- **Your status:** checked in today, or not yet.
- **Group activity:** check-ins this week and when the last one was posted.
  Counts only. No names, posts, or the group's question.
- **Check in** (main action) opens the group at the check-in form. **Open
  group** opens the group page.
- **New group** is a quieter button at the top, not a card.
- **No groups yet:** one welcome card explaining how to create a group or
  join one from an invite link.

This uses existing groups and check-ins data, so it needs no database
changes. "This week" starts Monday in the browser's time zone. Tiles show
two per row on desktop and one on phones (to review on screen).

## Visual style

Placeholder styling for now, built to change easily later:

- All colors, fonts, and shape come from the theme file. Components use
  theme values, not hard-coded colors, so a restyle means editing one file.
- Starting values: light mode, a warm neutral palette, the system font,
  sentence-case buttons, and rounded corners.
- The logo is a placeholder (an MUI icon and the "Daily Bread" name) until
  a real logo and asset set exist.

## Group page

Replaced by [TD-04](redesign/technical-designs/TD-04-group-composition-and-widgets.md);
the layout below is the earlier one.

Top to bottom, each section in its own card:

1. **Header:** group name and role tag.
2. **Check in:** the group's question, On track or Need support, the update
   field, and Post check-in. This is the main action, so it comes first.
3. **Recent check-ins:** the group's feed, newest first, with Refresh.
4. **Group settings (owner only):** edit the question and manage the invite
   link. These move out of the check-in form. Members don't see this card.

On desktop the cards form two columns: Check in with Group settings below
it on the left, and Recent check-ins on the right. Phones show one column in
the order above. The group name is the top bar title.

This also covers issue #20 (check-ins buried under other controls).

## Signed-out pages

- Logo and a one-line tagline centered above one card holding the form, on
  the same soft background.
- Links under the form switch between Sign in, Create account, and Forgot
  password.
- Invite and email-link messages show as a notice above the card.

## Feedback states

For the components in this redesign:

- **Loading:** a small spinner or placeholder shapes inside the card, never
  a blank page.
- **Errors:** an inline notice inside the card where it happened, with a
  Try again button. Typed text is kept, as today.
- **Success:** a short inline confirmation, such as "Check-in posted".
- **Empty:** a friendly line with the next step, such as "No check-ins yet.
  Be the first to share an update."

## Design conventions

A running log of the kinds of changes we've agreed. Apply each one
everywhere it fits so the app stays consistent.

- **Content lives on cards.** Every section uses the shared `ContentCard`.
  Don't style one-off boxes.
- **Standalone screens are centered.** Sign in, create account, forgot
  password, reset password, and loading use `CenteredLayout`: logo and
  tagline above one card, centered on the screen.
- **Signed-in pages look like a dashboard.** Comfortably full width on
  desktop, with cards and tiles in a grid. Avoid the generic single
  centered column.
- **Placeholder copy is marked.** Copy that isn't final, like the tagline,
  is wrapped in `Placeholder` so it's visibly temporary and easy to find
  later. The logo is a placeholder kept in one component (`Logo`), so the
  real logo only replaces that file.
- **The layout sets width, not the components.** Forms and sections fill
  their card. Widths and page padding come from layout components.
- **Theme values only.** Colors, fonts, and corner radius come from
  `src/theme.ts`.
- **Components stay small and organized.** Shared layout pieces go in
  `src/components/layout/`, feature parts in their own component files.
  `App.tsx` only decides what to show.
- **The top bar shows the page title.** Pages use `PageHeading`: the h1 is
  for screen readers only, and page actions (like New group) sit
  right-aligned above the cards. No duplicate visible title. Group pages are
  the exception: the identity header holds the visible h1, and the bar reads
  Group.
- **Widgets look like what they measure.** Keep visual variety; don't turn
  every interaction into the same statistics card. Current illustrations and
  animations are starting points.
- **Cohesive, not one theme.** Seed, sprout, and harvest were examples of
  meaningful visuals, not a requirement for every component. Pick a treatment
  that fits what is tracked, with a clear hierarchy and satisfying feedback.
- **Color follows the way of tracking.** Check off, add up, measure, and
  campaigns each have one theme color (`checkoff`, `tally`, `measure`,
  `campaign`), used on their controls and charts.
- **Banners stay for now.** Photos, more curated options, better defaults,
  and uploads may come later; no uploads or banner redesign yet.
- **Decoration waits for the visual pass.** Don't spend long on decorative
  assets. The visual design is provisional until a coordinated pass in F7.
- **Community stays prominent** at every screen width.
- **Others' personal goals are easy to open** (timeline, progress, widgets);
  only their creator can change or record them.
- **Visual work is approved by eye.** Review each checkpoint in the running
  app; passing tests is not enough.
- **Choices are picture tiles.** Setting something up uses tiles, switches,
  and sliders, not dropdowns, with only the fields that apply, beside a
  preview of the real page.
- **Shared data loads once.** Data used in more than one place, like your
  groups (drawer, page titles, My groups), comes from a shared provider
  (`GroupsProvider` / `useGroups`), not separate fetches per component.

## Known follow-ups

Gaps found after building steps 1–5. Next: a review pass walking each flow
(sign up → create group → invite → member joins → check in), adding to this
list, then sorting it into fix now and later.

**Consistency between old and new components**
- Headings are plain HTML at browser-default sizes, not theme typography.
- New components show messages in styled notices. Older ones (sign-in
  forms, profile, invite controls, joining) still show plain text.
- Sign-in screens repeat the name: the logo, then "Sign in to Daily Bread".
  "Forgot password?" and "Create an account" are full buttons, where the
  design calls for links.

**Thin or unfinished pages**
- Account is one card. The design calls for a second card for account
  actions, and Sign out is only in the top menu.
- Group page: the role tag sits alone on its own line, and the invite
  controls keep their old styling.
- Reset password, loading, and email-link error screens use the centered
  card but have no real design.

**User flow**
- A pending invite replaces the page content instead of showing over the
  current page. The signed-out invite notice is plain text.
- Check-in status is a dropdown. On track / Need support toggle buttons
  would take one tap.
- The drawer has no New group shortcut, is empty with no groups, and
  doesn't remember being expanded.

## Later

- Toast notifications for errors and success across other pages
- Styling polish for the top bar and drawer
- Final colors, logo, and icon set
- Streaks and "needs support" indicators on group cards (overlaps DB-33
  progress work)
