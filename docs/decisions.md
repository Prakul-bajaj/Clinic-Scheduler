# Decisions

## Decision 1 – Business rules in Postgres functions, not in the Next.js layer
- **Chose:** `SECURITY DEFINER` RPCs + triggers + RLS (clients have SELECT only).
- **Rejected:** Validating in Server Actions and writing with the service-role key.
- **Why:** Actions are public endpoints; the spec demands that double-booking, immutability and transitions hold even if app code is wrong. A transition and its timeline entry also commit atomically.

## Decision 2 – `UNIQUE(slot_id)` became a partial unique index
- **Chose:** `UNIQUE (slot_id) WHERE status <> 'cancelled'`.
- **Rejected:** A literal unique constraint (my first reading of the spec).
- **Why:** Cancelling must release the slot *and* keep the appointment row, so the slot has to be re-bookable; a plain unique constraint would block the second booking forever.
- **Later reversed:** Yes – found while writing the book/cancel/re-book test plan, before any code was written.

## Decision 3 – Read-side RPCs are `SECURITY INVOKER`
- **Chose:** Search, alerts and stats functions run as the caller so RLS scopes them (providers automatically get only their rows).
- **Rejected:** Definer functions with hand-written provider filters.
- **Why:** One source of truth for visibility; fewer places to forget a filter.

## Decision 4 – Filters, sorting and paging live in the URL
- **Chose:** Server Component reads `searchParams`, calls `search_appointments` (whitelisted `ORDER BY`, escaped `ILIKE`, `count(*) over()` for the total); TanStack Table runs in manual mode.
- **Rejected:** Client-side fetching/state for the table.
- **Why:** Shareable links, correct totals under filters, no data loaded that the page does not show.

## Decision 5 – Alerts as a query + polling
- **Chose:** `_alert_visible()` on the DB clock, polled every 60 s with TanStack Query (sidebar badge and page share one cache entry).
- **Rejected:** A scheduler/cron flipping flags; websockets.
- **Why:** The spec asks for a query; no moving parts, and the one-hour reappearance falls out of the predicate.

## Decision 6 – Test the SQL with PGlite
- **Chose:** Apply the real migrations to in-process Postgres with stubbed Supabase roles/`auth.uid()`.
- **Rejected:** Only manual testing, or requiring Docker/Supabase locally.
- **Why:** Fast, runs anywhere. Limitation: single connection, so the true concurrency test is a separate, opt-in test needing a real database.

## Decision 7 – `proxy.ts` and no `cacheComponents`
- **Chose:** Next 16's `proxy.ts`; removed the scaffold's experimental `cacheComponents`/`partialPrefetching`.
- **Why:** `middleware.ts` is deprecated in this version; the per-user, cookie-driven pages gain nothing from component caching and it forces Suspense boundaries everywhere.

## Decision 8 – No sign-up page; accounts are provisioned
- **Chose:** Staff accounts are created by the seed script or in the Supabase dashboard. The role is read from `public.profiles`.
- **Rejected:** A public sign-up page with a "front desk / provider" choice. Also an invite flow.
- **Why:** The brief says people sign in; it never says they register. A sign-up form that picks a role is a way to make yourself front desk. An invite or admin "create staff" screen is the right answer for a real clinic, but it is a feature of its own, so it is on the next-steps list.
- **Loose end, now closed:** Supabase's own sign-up endpoint was still enabled after deployment. Someone could create an auth user, but with no profile row they would have had no role and every query returned nothing. I switched it off in the Supabase dashboard afterwards; the project's auth settings now report sign-up as disabled.

## Decision 9 – One Next.js app on Vercel, not Render plus Vercel
- **Chose:** The whole app on Vercel, Supabase for data and auth.
- **Rejected:** Server code on Render, browser code on Vercel (the brief's example setup).
- **Why:** The brief says that split is one option, not a requirement. In this app the "server side" is server components and server actions inside the same Next.js process. Pulling it out meant a separate API service, CORS and cookies across two domains, and a rewrite of the data fetching, for no benefit to the ten goals.

## Decision 10 – Grant `service_role` explicitly (migration 0008)
- **Chose:** A migration granting `service_role` access to the public tables, sequences and functions, while keeping `appointment_events` insert/select only.
- **Rejected:** Running the seed some other way, or putting the grants in the seed script.
- **Why:** I assumed hosted Supabase gave the service role the same default privileges as the local stack. It does not, and the seed failed with "permission denied for table profiles". The grants belong in a migration so a fresh project works. The service role already bypasses RLS and is only used by the seed.
- **Later reversed:** Yes. My earlier assumption (local behaviour equals hosted behaviour) was wrong.

## Decision 11 – Provider schedule opens on the next 14 days
- **Chose:** `/provider/schedule` defaults to a date range (today plus 14 days); Daily and Weekly stay as tabs.
- **Rejected:** Keeping "today" as the default.
- **Why:** I booked a patient for Dr. Mehta two days ahead and it did not appear on her schedule. The data was right; the page only showed today, and nothing told her that. A schedule that hides tomorrow looks broken.
- **Later reversed:** Yes. Default was Daily to begin with.

## Decision 12 – Status colours are fixed; the theme was not
- **Chose:** One status-to-colour map used by the badges, the charts and the timeline markers (requested amber, confirmed blue, checked in teal, completed green, no show red, cancelled slate). The light and dark palettes follow a spec I was given.
- **Rejected:** My own dark palettes. I tried a near-black purple, then slate blue, then a warm brown with a gold accent, and did not like the contrast of the first one enough to stop there. Before I settled the other two I was given a fixed palette.
- **Why:** Status colours carry meaning, so they should not change when the theme does. For the theme itself, a fixed palette with known contrast was better than me guessing a fourth time.
- **Later reversed:** Yes. The dark theme changed three times.
