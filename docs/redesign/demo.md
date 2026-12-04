# Demo guide

A walkthrough of the redesign, sized for the 5–8 minute recording. The steps use only seeded data and were rehearsed on a fresh local seed. To run it on the deployed site, set that up with [deploy.md](deploy.md) and skip the commands below.

## Before recording

Run `npm run demo` from the repository root for a quick preview with seeded data and simulated sign-in. Open [Avery's owner view](http://127.0.0.1:5191/Daily-Bread/today) and [Blake's member view](http://127.0.0.1:5192/Daily-Bread/today). Both views share an in-memory copy of the database. To try an invitation as Blake, open the generated link on port `5192`. Restart the process to restore the seed.

For a rehearsal with real local Supabase Auth, use the steps below.

Seed on the day you record, so "today" is right. Resetting erases all local data.

```sh
npm run db:start --prefix supabase/tests
npm run db:reset --prefix supabase/tests
npm run seed:demo
npm run dev:local
```

- App: <http://localhost:5180/Daily-Bread/>
- Password for every demo account: printed by `seed:demo` and saved in `supabase/.temp/demo-accounts.txt`.
- Window 1: sign in as `avery@demo.example.com`.
- Window 2, private or another browser profile: sign in as `blake@demo.example.com`.
- Each action below can be done once per seed. After a practice run, reset and seed again.

## Walkthrough (as Avery unless noted)

| Time | Where | Do | Point out |
|---|---|---|---|
| 0:00 | My groups | Scroll the cards | Each group shows today's status and who has checked in |
| 0:20 | Focus Accountability | **Check in**; post a short message | One tap; participation and streaks update; pinned discussion; community beside the check-in |
| 1:00 | Same group | **Check-in history** | Calendar and table |
| 1:20 | 1% Better | Answer the question, **Post and check in** | One action answers, shares and checks in |
| 1:50 | Iron Pumpers | On Workouts, tap **+1** | Target met, and it counted as the check-in; the sprint counts the same record |
| 2:30 | Same group | Open Blake's "Stretch before bed" | Everyone can see personal goals; only the owner records |
| 2:50 | Creek Keepers | On Bird sightings, add **2** with a note | The challenge reaches 20, celebrates once, and shows each member's contribution |
| 3:30 | Savings Circle | Enter a new Emergency fund value; **Past goals and campaigns** | Measured goals, and history that is kept |
| 4:00 | New group | Name, icon, banner; **Add goal** (build up a total); **Create group** | Live preview; one studio for every kind of group |
| 5:00 | Invite | **Create new invite link**; open it in window 2 and **Join group** | Joining takes one step |
| 5:30 | Window 2, then 1 | Blake posts. Avery reloads, taps **Encourage** and **Pin for today** | Two members, one community |
| 6:00 | **Manage group** | Change the check-in to Weekly and save | The change is dated and starts next period; history is not rewritten |
| 6:20 | End | What each of you added, and AI use | Required by the submission |

If there is time: Study Accountability (a rest day), Sunday Table (weekly, with a change coming), Seek First (a goal that requires a response), Reading Campaign (a completed campaign, no widgets). For a phone view, narrow the window or use the browser's device toolbar.

## Expect on camera

- A group created during the recording expects nobody for its first, partial period. Checking in still counts.
- Schedule and target changes start next period, so show the notice rather than the result.
- An account made with **Create account** shows as "Group member" until it saves a display name on the Account page.
- The local app shows a "Local database" badge.

## If something goes wrong

Reset, seed again and reload both windows. The password changes with each seed unless `DEMO_PASSWORD` is set. Seeded dates were checked on a Thursday; if you record on another day, do a practice run first.
