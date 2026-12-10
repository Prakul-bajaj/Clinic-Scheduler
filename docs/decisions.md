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
