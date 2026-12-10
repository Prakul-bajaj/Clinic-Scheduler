# Architecture

## Moving pieces
- **Browser** – React 19 client components only where interaction is needed (forms, dialogs, TanStack Table/Query, charts).
- **Next.js server (Vercel)** – Server Components fetch data as the signed-in user; Server Actions and two Route Handlers (`/api/alerts`, `/api/export/schedule`) perform mutations/reads; `src/proxy.ts` refreshes the Supabase session and redirects by role.
- **Where it runs** – the Next.js app is deployed on Vercel (https://clinicscheduler.vercel.app/); Postgres and Auth are a hosted Supabase project. There is no separate API server: I considered putting the server code on Render and decided against it (decisions.md, decision 9).
- **Supabase Auth** – email + password, session in HTTP-only cookies via `@supabase/ssr`. No public sign-up.
- **Supabase Postgres** – the system of record *and* the rule engine: constraints, triggers, RLS and `SECURITY DEFINER` RPCs hold the business rules. The app uses the anon key + the user's session; the service-role key exists only for the seed script.

Browser → (Server Action / fetch) → Next server → supabase-js (user JWT) → PostgREST → Postgres function → tables.

## One request end to end: provider checks a patient in
1. The button (enabled only when status = Confirmed – a hint) calls `transitionAppointmentAction`.
2. `runAction` re-authenticates (`auth.getUser()`), loads the role from `profiles`, validates input with Zod.
3. `supabase.rpc('transition_appointment_status')` runs as that user; the function locks the row, checks role/ownership/status/time rules, sets a transaction-local flag, updates the row, and appends the timeline event – one transaction.
4. A guard trigger independently rejects any status change not coming from an RPC or not on the lifecycle graph.
5. The action returns `{ok}` / a friendly error; the client toasts and `router.refresh()` re-renders the server page.

## Not built (and why)
- A sign-up page or staff-management screen: accounts are provisioned, roles live in `profiles` (decision 8).
- Patient accounts / self-service, reminders, waitlists, billing: out of scope (stretch).
- A scheduler/cron for alerts: the spec asks for a query; the browser polls every 60 s.
- Realtime subscriptions: polling is enough for the volume.
- Distributed rate limiting: in-memory throttle only (documented).
- Cross-appointment patient records: patients are free-text names, so "previous visits" means notes on this appointment.
