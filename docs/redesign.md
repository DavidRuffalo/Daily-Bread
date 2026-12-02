# Redesign: pages, navigation, and tools

Status: agreed direction, not built. The group page and feedback states
come in later sections.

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
- **Width:** a centered column with a maximum width on desktop, and full
  width with small margins on phones. Cards stack on narrow screens.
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
changes.

## Visual style

Placeholder styling for now, built to change easily later:

- All colors, fonts, and shape come from the theme file. Components use
  theme values, not hard-coded colors, so a restyle means editing one file.
- Starting values: light mode, a warm neutral palette, the system font,
  sentence-case buttons, and rounded corners.
- The logo is a placeholder (an MUI icon and the "Daily Bread" name) until
  a real logo and asset set exist.

## Later

- Group page structure: check-ins, the question, invites
- Feedback states: loading, errors, success, empty
- Final colors, logo, and icon set
- Streaks and "needs support" indicators on group cards (overlaps DB-33
  progress work)
