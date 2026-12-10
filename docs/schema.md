# Schema

Full DDL: `supabase/migrations/0001_schema.sql`. All timestamps are `timestamptz` (UTC).

| Table | Columns |
|---|---|
| `profiles` | id (uuid PK → auth.users), full_name, role (`front_desk`\|`provider`), is_active, created_at |
| `providers` | id, profile_id (unique → profiles), specialty, display_name, created_at |
| `availability_slots` | id, provider_id, start_time, end_time, status (`available`\|`booked`), archived_at, created_by, created_at |
| `appointments` | id, slot_id, scheduling_provider_id, patient_name, patient_phone, patient_notes, status (6 values), cancellation_reason, start_time, end_time, dismissed_at, dismissed_by, created_by, created_at, updated_at |
| `appointment_supporting_providers` | (appointment_id, provider_id) PK, added_by, added_at |
| `visit_notes` | id, appointment_id, author_provider_id, content, created_at, updated_at |
| `appointment_events` | id (identity), appointment_id, event_type, from_status, to_status, actor_id, actor_role, details jsonb, created_at |

## Relationships
- provider 1—N slots; slot 1—(0..1 live) appointment; provider 1—N appointments (scheduling); appointment 1—N notes; appointment 1—N events.
- **Many-to-many:** appointments ↔ providers through `appointment_supporting_providers`.

## Database vs application
Database: slot non-overlap (gist exclusion on non-archived slots), `end > start`, one live appointment per slot (partial unique), cancellation reason required for cancelled rows, append-only events (triggers + revoked privileges), lifecycle graph + "status only via RPC" (trigger), frozen booked slots (trigger), supporting ≠ scheduling (trigger), note author must be on the appointment (trigger), RLS read scoping, all role checks inside RPCs.
Application: input shape validation (Zod), UI hints (disabled buttons), error wording for raw constraint errors, CSV escaping, login throttle. Rules that protect data integrity live in the DB so no code path, including a future one, can bypass them.

## Deliberate denormalisation
`appointments.start_time/end_time` copy the slot's times (the spec asks for it; makes history, search and alerts independent of slot changes and avoids a join). `scheduling_provider_id` is copied from the slot so reassignment can change it without rewriting slot history.

## What breaks first at 100×
`search_appointments` uses `ILIKE '%…%'` on patient name plus `count(*) over ()` – needs a `pg_trgm` index and keyset pagination. The weekly no-show function scans appointments per week; add a summary table or materialised view. `appointment_events` grows fastest – partition by month. RLS on `provider_on_appointment` runs a subquery per row; at scale denormalise provider ids onto events/notes.

## Privileges (migrations 0003, 0007, 0008)
Clients (`authenticated`) get `SELECT` on tables and `EXECUTE` on an explicit list of functions; `anon` gets nothing. `service_role` is granted everything in `public` by `0008` (hosted projects do not do this by default), except `UPDATE`, `DELETE` and `TRUNCATE` on `appointment_events`, so even the seed key cannot rewrite history.
