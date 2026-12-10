# Submission

## Links

- **GitHub repository:** https://github.com/Prakul-bajaj/Clinic-Scheduler
- **Live application:** https://clinicscheduler.vercel.app/

## Notes for the reviewer

- The app is on Vercel, which does not sleep, so it should load straight away. The database is a free
  Supabase project. Free Supabase projects pause after about a week without traffic; if the first
  sign-in hangs or errors, that is almost certainly why, and it needs a minute after being resumed.
- The first commit in the history is the whole initial build, committed at once. I started committing
  in steps late, which I should have done from day one. Everything after `353d391` is committed as it
  happened. `docs/plan.md` and `docs/ai-prompts.md` describe the order I actually built things in,
  in place of the commit log.
- There is no sign-up page, on purpose. Staff accounts are created by the seed script
  (public sign-up is also switched off in Supabase) and the role is read from the `profiles` table. See decision 8 in `docs/decisions.md`.
- The data is demo data (about 3 weeks of slots, 46 appointments, notes, supporting providers, a few
  Requested appointments inside the next 24 hours so the alerts page has something in it).

## Demo credentials

Same password for every account: `Clinic#Demo2026`

| Role | Email |
|------|-------|
| Front desk | frontdesk1@clinic.test |
| Front desk | frontdesk2@clinic.test |
| Provider (General Medicine) | dr.mehta@clinic.test |
| Provider (Dentistry) | dr.iyer@clinic.test |
| Provider (Physiotherapy) | dr.khan@clinic.test |
| Provider (Cardiology) | dr.rao@clinic.test |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | Next.js 16 (App Router), React 19, Tailwind 4, TanStack Table and Query, Recharts, react-hook-form + Zod | Server components let every page query as the signed-in user, so row level security does the filtering. Tables and charts are the only heavy client parts. |
| Backend | Thin Next.js server actions and two route handlers, calling Postgres functions | The rules (transitions, double booking, immutability) live in the database, so the app code is mostly "authenticate, validate shape, call the function". |
| Database | Supabase Postgres and Auth | One place for data, auth and RLS. Constraints, triggers and `SECURITY DEFINER` functions carry the business rules. |
| Hosting | Vercel (app) and Supabase (database and auth) | The brief suggests Render for server code. I did not split it: the server code is part of the Next.js app, so splitting meant a rewrite for no gain. |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Roles come from `profiles`. Provider-for-another-provider writes and provider confirm/cancel are rejected by the database (checked against the live DB, not just the UI). |
| 2 | Appointment slots | Done | Create, edit while unbooked, archive, restore. A booked slot cannot be edited or have its history removed. |
| 3 | Visit notes | Done | Author-only editing, shown in order on the appointment. |
| 4 | Appointment status | Done | One `transition_appointment_status` function owns the rules, plus a trigger that rejects status changes made any other way. Error messages explain the reason. |
| 5 | Care team | Done | Supporting providers (many to many). A provider's schedule lists appointments where they are scheduling or supporting. |
| 6 | Finding appointments | Done | Search, provider/status/date filters, sort, pagination with total, all in one SQL function. State is in the URL. |
| 7 | Bulk availability and CSV | Done | Recurring generator reports created and skipped (with reasons). CSV export for one day, front desk only. |
| 8 | Dashboard | Done | Headline numbers, by provider, by status, 8-week no-show chart. The charts are on the front desk dashboard; the provider dashboard has the numbers and today's list only. |
| 9 | Immutable history | Done | Append-only table: update, delete and truncate are blocked by triggers and by revoked privileges, including for front desk and the service role. |
| 10 | Unconfirmed alerts | Done | A query on the database clock, a count badge in the sidebar, dismiss, and reappearance one hour before start. The page polls every 60 seconds. |

Tests: 53 in total. 52 run in-process against the real migrations (PGlite) and pass. The one two-connection
booking race needs a real Postgres; I ran it against a local Supabase stack and it passes (it is skipped
by default).

## How much time did you actually spend?

- Project setup, Next.js configuration and Supabase integration                             30 minutes
- Database schema, tables, relationships, constraints and RLS policies                      1 hour
- Authentication and role-based access for Front Desk and Providers                         40 minutes
- Appointment scheduling, availability management and double-booking prevention             1 hour
- Appointment lifecycle, supporting providers, visit notes and activity timeline            1 hour
- Dashboard, appointment filters, alerts and CSV export                                     45 minutes
- UI polishing, testing, debugging and documentation                                        45 minutes
- Total                                                                                     5 hours 30 minutes

## What would you do next, with another 12 hours?

- An admin screen to create and deactivate staff accounts. Right now that is a script or the Supabase
  dashboard, which is fine for a demo and not for a clinic.
- Browser tests (Playwright) for the main flows. I checked the UI by hand and with a few scripted
  checks, but there is no automated UI test suite.
- A trigram index on patient name and keyset pagination, before the appointments table gets big.
- A printable day sheet and an email digest of tomorrow's unconfirmed appointments, because the front
  desk in the brief would use both.

## What are you least happy with in this codebase, and why?

- **The git history.** One big first commit. It hides the order I built in, which is the thing the
  brief says it wants to see.
- **The login throttle is in memory**, so it resets whenever a serverless instance restarts. Supabase's
  own limits are the real protection; mine is best effort.
- **`src/types/database.ts` is maintained by hand** instead of generated, because I wanted the project to
  build without a live database. It can drift from the migrations.
- **Search uses `ILIKE '%…%'`.** Fine at this size, a seq scan at 100x.
- **Account provisioning is manual.** Sign-up is switched off in the Supabase settings, so a new staff
  member exists only if I run the seed script or add them in the dashboard. Fine for a demo, not for
  a real clinic (see "next" above).
