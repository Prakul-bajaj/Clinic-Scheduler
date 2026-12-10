# Multi-Provider Clinic Appointment and Management System

Internal platform for front-desk staff and providers: availability, booking, appointment lifecycle,
permanent activity timeline, unconfirmed-appointment alerts and a management dashboard.
(The original assignment brief is in `docs/assignment-brief.md`.)

**Stack:** Next.js 16 (App Router, TypeScript strict) · Tailwind 4 + shadcn-style components · Recharts ·
TanStack Table / Query · Supabase (Postgres + Auth via `@supabase/ssr`) · Zod + react-hook-form · date-fns-tz.

## Setup

Requires Node 20+ (Node 22 recommended; supabase-js warns on 20).

```bash
npm install
cp .env.example .env.local      # fill in the Supabase URL, anon key, service-role key
```

### 1. Database migrations
Create a Supabase project, then either:
- **CLI:** `supabase link --project-ref <ref> && supabase db push`, or
- **SQL editor:** run `supabase/migrations/0001…0008_*.sql` in order.

Migrations: `0001` schema/constraints · `0002` helpers + triggers · `0003` RLS + privileges ·
`0004` slot RPCs · `0005` appointment/notes/alert RPCs · `0006` read RPCs · `0007` function grants · `0008` `service_role` grants (hosted projects need these before the seed script works).

### 2. Seed demo data
```bash
npm run seed
```
Creates 2 front-desk users, 4 providers (General Medicine, Dentistry, Physiotherapy, Cardiology),
~3 weeks of 30-min slots (7 days back, 14 ahead), appointments in every status (including Requested
ones within the next 24 h for the alerts demo, one already dismissed), visit notes, supporting
providers and two archived slots. Re-running skips existing data; use `supabase db reset` to start over.
The service-role key is used **only** by this script.

### 3. Run
```bash
npm run dev          # http://localhost:3000
npm run build && npm start
```
Other scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run gen:types` (needs `SUPABASE_PROJECT_ID` and the Supabase CLI).

> `src/types/database.ts` follows the shape of `supabase gen types`, but is hand-maintained so the project
> builds without a live database. Regenerate it with `npm run gen:types` against your project.

### Deploy
Live: https://clinicscheduler.vercel.app/. To deploy your own: Vercel, import the repo, set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`NEXT_PUBLIC_CLINIC_TIMEZONE`. Do **not** add the service-role key. In Supabase Auth settings disable public
sign-ups (users are created only by the seed/admin script; there is deliberately no sign-up page, see `docs/decisions.md` #8).

## Demo credentials (demo only)
Password for every account: `Clinic#Demo2026`

| Role | Email |
|---|---|
| Front desk | frontdesk1@clinic.test, frontdesk2@clinic.test |
| Provider (General Medicine) | dr.mehta@clinic.test |
| Provider (Dentistry) | dr.iyer@clinic.test |
| Provider (Physiotherapy) | dr.khan@clinic.test |
| Provider (Cardiology) | dr.rao@clinic.test |

## Lifecycle

```
Requested ──confirm (front desk)──▶ Confirmed ──check in (provider)──▶ Checked In ──complete (provider)──▶ Completed
    │                                   │
    └─cancel + reason (front desk)─┐    ├─no-show (provider, only after start time)─▶ No Show
                                   ▼    └─cancel + reason (front desk)─▶ Cancelled
                              Cancelled      (cancel never allowed after check-in; cancelling releases the slot)
```

## Permission matrix

| Action | Front desk | Scheduling provider | Supporting provider | Other provider |
|---|---|---|---|---|
| Create/edit/archive/restore slots | any provider | own only | own only | own only |
| Book, reassign, add/remove supporting | ✔ | ✘ | ✘ | ✘ |
| Confirm / cancel (reason required) | ✔ | ✘ | ✘ | ✘ |
| Check in / complete / no-show | ✘ | ✔ | ✘ | ✘ |
| View appointment, timeline | all | ✔ | ✔ | 404 |
| Add visit note | ✘ | ✔ | ✔ | ✘ |
| Edit a visit note | ✘ | author only | author only | ✘ |
| Alerts, dashboard charts, CSV export | ✔ | ✘ | ✘ | ✘ |

## How the requirements are enforced
- **No double booking:** `EXCLUDE USING gist (provider_id =, tstzrange(start,end) &&) WHERE archived_at IS NULL`; `book_slot` takes `SELECT … FOR UPDATE`; partial unique index on live appointments per slot.
- **Immutable timeline:** `BEFORE UPDATE/DELETE` row trigger and `BEFORE TRUNCATE` statement trigger raise; UPDATE/DELETE/TRUNCATE revoked from `anon`, `authenticated`, `service_role`; INSERT only through the internal `_log_event` (not executable by clients).
- **Valid transitions:** single function `transition_appointment_status` (role, ownership, current status, no-show-after-start, mandatory reason) plus a trigger that rejects any status change outside an RPC or outside the lifecycle graph. Clients have `SELECT` only on every table.
- **Booked slots frozen:** RPC checks and a trigger.
- **Roles** are read from `public.profiles` (never `user_metadata`); inactive users resolve to no role, so RLS and every RPC deny them.
- **Alerts** are a pure query (`_alert_visible`) on the DB clock; the UI polls every 60 s.
- **Clock:** every "now" comparison is `now()` in Postgres. Clinic-timezone boundaries (today / week / 8-week chart) are computed in SQL with the timezone passed from `NEXT_PUBLIC_CLINIC_TIMEZONE`.
- **Every Server Action / Route Handler** re-authenticates and re-checks the role (`runAction`, `requireActionUser`); `src/proxy.ts` (Next 16's renamed middleware) only refreshes sessions and redirects for UX.

## Assumptions (documented choices)
1. **Supporting providers** can view the appointment and add/edit their *own* notes; only the scheduling provider changes status.
2. **One live appointment per slot:** the spec's `UNIQUE(appointments.slot_id)` is implemented as a *partial* unique index `WHERE status <> 'cancelled'`. A literal unique constraint would make a released slot impossible to re-book, contradicting "cancelling releases the slot and the appointment row stays".
3. **"Previous visit notes"** = the notes already written on that appointment (patients have no identity record to link visits across appointments).
4. **"Scheduled today"** counts non-cancelled appointments starting on the clinic-local day; **"checked in now"** counts all `checked_in` appointments.
5. **No-show rate** = no-shows ÷ non-cancelled appointments whose start has passed, per clinic-local Mon–Sun week.
6. **Alert window:** `now < start ≤ now+24h`; once the start passes the alert disappears.
7. **Dashboard by-provider / by-status charts** cover 14 days either side of today.
8. **Reassign** is allowed from Requested/Confirmed; status is kept, a pending alert dismissal is cleared, and the new scheduling provider is removed from the supporting list if present.
9. Providers may also use the bulk-recurring generator for their own slots (same RPC, own provider only).
10. Cancelled appointments cannot receive notes or new supporting providers.
11. Restoring a past slot is allowed (it just cannot be booked); creating/booking/moving into the past is rejected.
12. **Login throttling** is in-memory (5 failures / 15 min per IP and per email) – best effort per serverless instance; Supabase Auth's own rate limits apply on top. Failed logins, inactive users and unknown users all return the same message.
13. Seed data is written with the service role (the app itself refuses to create past appointments).
14. A gist exclusion constraint cannot be deferred, so races on slot creation surface as the friendly "already has a slot overlapping that time" error rather than a retry.

## Tests
`npm test` runs Vitest:
- `tests/db/safeguards.test.ts` – applies the real migrations to an in-process Postgres (PGlite + `btree_gist`) with `anon`/`authenticated`/`service_role` roles and RLS, covering double booking, transition rules, timeline immutability, provider isolation, notes, reassignment, recurring-slot reporting and caps, search/pagination, and alert dismissal/reappearance (by moving appointment times).
- `tests/db/concurrency.test.ts` – a true two-connection race for the same slot. PGlite is single-connection, so this runs only against a real Postgres: `TEST_DATABASE_URL=postgresql://… npm test` (needs migrations + seed). It is skipped by default. I ran it against a local Supabase stack and it passes.
- `tests/unit/*` – CSV injection escaping, Zod schemas, timezone helpers, login throttle, error translation.

### Manual test plan (against a seeded project)
1. Sign in as `frontdesk1`: dashboard tiles/charts load; sidebar shows the alert badge.
2. Appointments → Book: search slots, book two different patients; open one → Confirm, Cancel (empty reason is refused), Reassign, add/remove supporting provider; check the timeline.
3. Open the same free slot in two browsers and book at once: one gets "no longer available".
4. Alerts: dismiss one; it stays hidden until one hour before start.
5. Provider availability: bulk-generate over existing slots → report lists skipped slots with reasons; archive/restore; export CSV for a day.
6. Sign in as `dr.mehta`: only own/supporting appointments; paste another provider's appointment URL → 404; check in / complete; no-show disabled before start; add and edit a note; another provider cannot edit it.
7. Visit `/provider/dashboard` as front desk (and vice versa) → redirected to your own dashboard.
