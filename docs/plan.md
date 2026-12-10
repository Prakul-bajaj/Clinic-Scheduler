# Plan

Build order (each phase finished before the next): setup → migrations/RLS/RPCs (with PGlite tests alongside) → auth & role routing → availability → appointments/lifecycle/timeline → alerts → provider portal & notes → dashboards/charts → CSV export → seed, tests, README.

Why this order: the database is where the hard rules live, so it was built and tested first; UI then became thin callers of tested RPCs.

**Estimate vs actual, and session breakdown:** _to be filled in by the author – not recorded here._

**Cut / not verified:** the application has not been run end to end against a live Supabase project in this environment (only built, linted, type-checked, smoke-tested unauthenticated, and its SQL tested on PGlite); the seed script and the real-Postgres concurrency test have not been executed.
