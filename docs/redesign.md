# Redesign: pages, navigation, and tools

Status: agreed direction, not built. Part 1 of the redesign. Visual style,
page layout, the group page, and feedback states come in later sections.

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

## Later sections

- Visual style: colors, light or dark, fonts, logo
- Page layout: widths and spacing on phone and desktop
- Group page structure: check-ins, the question, invites
- Feedback states: loading, errors, success, empty
