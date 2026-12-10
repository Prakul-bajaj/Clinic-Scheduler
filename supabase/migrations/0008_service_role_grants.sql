-- 0008_service_role_grants.sql
-- Hosted projects do not auto-grant privileges on public objects to service_role
-- (local Supabase does). service_role is used only by server-side tooling
-- (e.g. `npm run seed`) and already bypasses RLS.

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- appointment_events is append-only (see 0003_rls.sql): keep it that way.
revoke update, delete, truncate on public.appointment_events from service_role;
