# Plan

## Order I built in, and why

1. **Setup**: Next.js scaffold, Supabase project, env handling.
2. **Database first**: migrations for the schema, helpers and triggers, RLS, then the functions the app
   calls (slots, appointments, reads). I wrote PGlite tests next to each piece. The rules the brief cares
   about (no double booking, valid transitions, a timeline nobody can edit) are database problems, so I
   wanted them nailed down and tested before any screen existed.
3. **Auth and role routing**: login, session cookies, redirects by role.
4. **Availability**: slot forms, the bulk generator and its report, archive and restore.
5. **Appointments**: booking, lifecycle buttons, supporting providers, timeline.
6. **Alerts**, then the **provider portal and visit notes**.
7. **Dashboards and charts**, then the **CSV export**.
8. **Seed, tests, README.**

After that the UI was thin callers of functions that already had tests, which is why the screens went
quickly.

## What happened after the first build

Roughly in order:

- Ran it against a real Supabase project for the first time. The seed failed with "permission denied for
  table profiles": hosted projects do not give `service_role` table privileges by default, local ones do.
  Fixed with migration `0008` (decision 10).
- The seed also needs `NODE_OPTIONS=--experimental-websocket` on Node 20.
- Redesigned the UI (layout, login page, cards, dialogs, dark mode), then changed the palette more than
  once (decision 12). That introduced a dialog placement bug (see `ai-prompts.md`), now fixed.
- Booking for Dr. Mehta on a later date looked like it had failed: her schedule opened on "today" only.
  Changed the default to the next 14 days (decision 11).
- First `git push` was blocked by GitHub's secret scanning because `supabase/.temp/` from the local
  Supabase CLI had been committed. Untracked and ignored it.
- Deployed to Vercel.
- Final check of the live site found a React hydration error on the alerts page (the "updating…" text
  rendered on the first client render but not in the server HTML). Fixed by waiting until after hydration.

## Estimate vs actual

The brief budgets about 12 hours. I spent about 5 hours 30 minutes in total:

| Area | Time |
|---|---|
| Setup, Next.js config, Supabase integration | 30 min |
| Schema, relationships, constraints, RLS | 1 h |
| Auth and role-based access | 40 min |
| Scheduling, availability, double-booking prevention | 1 h |
| Lifecycle, supporting providers, notes, timeline | 1 h |
| Dashboard, filters, alerts, CSV export | 45 min |
| UI polish, testing, debugging, docs | 45 min |

That is well under the budget, which is partly why the stretch items were not attempted: I used the spare
time on verification and deployment problems instead (the list above).

## What I cut, or did not do

- Everything on the stretch list (reminders, recurring appointments, patient booking view, waitlist,
  visit types, rooms, billing, digest).
- A staff management screen (decision 8).
- Realtime updates. Alerts poll once a minute.
- Automated browser tests.

## What was and was not verified

- Rules in SQL: 52 PGlite tests against the real migrations, plus a two-connection race test run against
  a local Supabase stack (it passes; it is skipped unless `TEST_DATABASE_URL` is set).
- Live database: I also tried the forbidden moves against the hosted project (provider creating a slot
  for someone else, cancelling after completion, editing the timeline, writing the status column
  directly) and each was refused.
- UI: checked by hand in light and dark and at desktop and phone widths. No automated UI tests.
