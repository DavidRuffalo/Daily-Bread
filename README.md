# Daily Bread

A web app for small groups to stay consistent with shared goals,
habits, and commitments.

Built with React, TypeScript, Vite, Material UI, and Supabase.

[Final submission and verification](docs/final-submission.md)

## Run the sample demo

From a fresh checkout with Node.js 24, run these commands in the repository root.

```powershell
npm.cmd ci
npm.cmd run demo
```

Open the [owner demo](http://127.0.0.1:5177/Daily-Bread/today). The demo
starts signed in as Alex with a partly completed Today routine, the
Scripture challenge, and two sample groups. In **Morning readers**, you can
submit the open weekly check-in, view previous weeks, load older history,
try the history filters, and try owner controls such as renaming the group
or removing a sample member.

Run `npm.cmd run demo -- --member` in another terminal and open the
[member demo](http://127.0.0.1:5178/Daily-Bread/today) to view the same
starting data as Casey with member permissions. The two previews keep
independent in-memory records. Supabase credentials and email are unnecessary.

Press Ctrl+C in either terminal to stop that preview. Restart it and reload
the page to restore the seed data and sample account. On macOS or Linux,
use `npm` in place of `npm.cmd`.

## Current functionality

- Email/password signup with confirmation-email instructions
- Navigation between sign-in and signup
- Email/password sign-in with an existing account
- Request a password reset email and choose a new password from its link
- Signed-in screen showing the current user's email
- Session restoration after refreshing
- Sign-out for the current session
- Loading states and authentication error messages
- Load, edit, and clear your display name on the signed-in screen
- Create a group and automatically become its owner
- List your groups and open a basic group detail view
- Owners can create, copy, replace, and revoke group invite links
- Signed-in recipients can review an invitation and join as members
- Group members can post a status and short check-in, and read recent group updates
- Owners can customize the group's check-in question; posts retain their original question

Customizable recurring check-in forms are planned.

See [check-in questions](docs/check-in-prompts.md) for the required new
database migration and validation status before testing this feature.

See [password recovery](docs/password-recovery.md) for behavior, setup, and verification.

## Check a fresh checkout

Use Node.js 24 and npm from the repository root. These commands have been
verified with Node.js 24.20.0 and npm 11.19.0. The example browser settings
let Vite bundle the full sign-in UI without connecting to a Supabase project.

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm.cmd ci
npm.cmd run lint
npm.cmd run build
npm.cmd ci --prefix supabase/tests
npm.cmd test --prefix supabase/tests
```

On macOS or Linux, use `test -f .env.local || cp .env.example .env.local`
for the first line and `npm` in place of `npm.cmd` for each command.

These checks run without a hosted account. The SQL runner applies
the migrations in order to an in-memory database, checks role access and
fixture rollback, and verifies the check-in question upgrade with existing
rows. [Database setup and tests](supabase/README.md)

## Run locally

1. Install the app dependencies with `npm.cmd ci` if you skipped the checkout checks.

2. If `.env.local` does not already exist, create it:

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. In `.env.local`, enter the project URL and publishable key from the
   Supabase dashboard for the development project you intend to use.

   ```dotenv
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your-key-here
   ```

   These values are available to browser code. Use the publishable key,
   never a secret or service-role key. `.env.local` is ignored by Git.

4. Start the development server:

   ```powershell
   npm.cmd run dev
   ```

5. Open the printed Local URL with the `/Daily-Bread/` path. A fresh
   browser session displays **Sign in to Daily Bread**. To check session
   restoration, sign in with an existing test account and refresh.

Restart the server after changing environment settings.
Press Ctrl+C to stop it.

For a new Supabase project, apply the repository migrations to that
project before testing profiles, groups, or check-ins. The database guide
includes the migration commands and how to check the target project.
[Database setup and migrations](supabase/README.md#apply-and-verify)

## Signup configuration

In Supabase, enable email signup and email confirmation. Under
**Authentication > URL Configuration**, set:

- **Site URL:** `https://davidruffalo.github.io/Daily-Bread/`
- **Redirect URLs:** `http://localhost:5173/Daily-Bread/` and
  `https://davidruffalo.github.io/Daily-Bread/`

Use the actual Vite port if it differs from `5173`. The app requests a
confirmation redirect to the current origin plus Vite's `/Daily-Bread/`
base path. Keep the local server running when testing a local confirmation
link. See [Supabase's redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls).

Before testing signup or password recovery on the shared project, give
the other maintainer a heads-up. Supabase's built-in email provider
delivers only to project team addresses and allows two Auth emails per
hour across the project. [Supabase email limits](https://supabase.com/docs/guides/auth/auth-smtp)

Choose **Create an account** on the sign-in screen and use your team
address. After submitting, follow the confirmation link in your inbox,
then sign in. The app clears the password and disables further signup
submissions while showing the confirmation instructions.

## Manually created test account

A project maintainer can create a development account through
Supabase → Authentication → Users → Add user → Create new user.

Use an email you control and a private test password. Auto Confirm User
can mark this specific test account as confirmed without an email link.
This does not test the email-verification flow.

## Browser checks against hosted Supabase

Use a dedicated test account for these checks. Follow the signup and
recovery coordination above before any step that sends an email.

- The sign-in and signup screens can navigate to each other.
- Signup with a new email shows confirmation instructions and clears the password.
- The confirmation email arrives and its link returns to the app.
- The confirmed account can sign in.
- Correct credentials open the welcome screen.
- Refreshing keeps the user signed in.
- Sign out returns to the login form.
- Refreshing after sign-out keeps the user signed out.
- An incorrect password displays an error.
- A rejected signup displays an error and allows another attempt.
- An offline signup request shows connection and retry guidance, then enables the form again.
- An expired or already-used confirmation link shows an explanation on the sign-in screen.
- A saved display name appears in the welcome message and survives refreshing.
- Clearing the display name saves an unset name and restores the default heading.
- A profile load or save failure provides feedback and allows retrying.

On November 10, 2026, David reported successful local browser checks for
form navigation, signup feedback and password clearing, email delivery,
confirmation-link return, sign-in with the new account, session persistence
after refresh, and sign-out followed by a signed-out refresh. A one-character
password was rejected with a minimum-six-character error, and David confirmed
the form remained editable afterward. Offline signup displayed connection
and retry guidance, and the submit button became available again, as shown
in David's browser screenshot. David also verified that an already-used
confirmation link returning `error_code=otp_expired` displayed guidance on
the sign-in screen, removed the error fields from the URL, and still allowed
normal sign-in afterward. A newly expired link and the deployed signup flow
have not yet been verified.

The profiles migration and hosted SQL access checks have passed. On November 10,
2026, David verified saving a display name and retaining it after reload,
clearing the name and retaining the empty field and default heading after
reload, and reading and updating separate names across two accounts without
overwriting either account's profile. An offline save displayed an error,
retained the draft name and previous welcome heading, and enabled another
attempt. After restoring the connection, David saved the draft successfully
and verified it after reload. David also verified that a freshly signed-up
account loaded the empty profile form. A subsequent hosted read-only check
confirmed three accounts, three profiles, and no accounts missing profiles.
Blocking the profile-load request displayed an error and retry button.
After disabling the block, David verified that retry restored the saved
profile without refreshing. The deployed profile UI has not yet been
verified. See
[`supabase/README.md`](supabase/README.md) for database setup and verification.

## GitHub Pages

The app is published at https://davidruffalo.github.io/Daily-Bread/.
The deployment workflow builds and publishes pushes to `main`.

One-time repository setup:

1. In **Settings > Pages**, set **Source** to **GitHub Actions**. Vite needs
   a build step; publishing the source branch directly does not build the app.
2. In **Settings > Secrets and variables > Actions > Variables**, add
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using the same
   public browser settings as `.env.local`. Never use a secret or service-role key.
3. Merge to `main`, then check **Actions > Deploy to GitHub Pages**.

Vite's base path is `/Daily-Bread/` so built assets load at the project URL.
The workflow fails before publishing if either Supabase setting is missing.

## Planning docs

Use the shared backlog on `main` to find owners, task IDs, dependencies,
and acceptance checks. [Parallel backlog](docs/parallel-backlog.md)

Database migrations and access-check instructions are in
[`supabase/README.md`](supabase/README.md).

Group creation and its completed local checks are recorded in
[`docs/group-creation.md`](docs/group-creation.md). Invite behavior,
verification results, and live browser checks are in
[`docs/group-invites.md`](docs/group-invites.md).
The first check-in form, visibility rules, and validation results are in
[`docs/group-check-ins.md`](docs/group-check-ins.md).
