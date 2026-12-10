# AI prompts

This project was generated with Claude Code (Sonnet 5.5).

## Whole-system build
### Prompt
One long specification: Next.js + Supabase clinic system, mandatory DB safeguards (exclusion constraint, append-only timeline, transition function, RLS, RPC list), security requirements, routes, edge cases, deliverables and a 10-phase build order.
### What you got
Migrations, RPCs, Next.js app, seed, tests, docs.
### What you corrected
- Scaffold shipped with experimental `cacheComponents` and a `middleware`→`proxy` rename: removed the former, used `proxy.ts`.
- Spec's literal `UNIQUE(slot_id)` contradicted "cancel releases the slot": changed to a partial unique index (see decisions.md #2).
- First alert-reappearance test was wrong (it dismissed "now" then moved the start time); fixed the test to model a dismissal made earlier.
- TypeScript inferred `null` from a `unwrap<T>(data: T | null)` helper; replaced with `NonNullable<D>` plus `unwrapMaybe`.
- An attempt to stop the smoke-test server with a blanket `taskkill` was denied; used the tracked background task instead.

_Add your own follow-up prompts here if you continue the work._
