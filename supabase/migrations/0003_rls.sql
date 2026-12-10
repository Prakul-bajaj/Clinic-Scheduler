-- 0003_rls.sql
-- Row Level Security + table privileges.
--
-- Clients (anon / authenticated) get SELECT only. Every write goes through a
-- SECURITY DEFINER function (0004+), which is the only code path that can
-- insert/update rows on behalf of a user.

alter table public.profiles                        enable row level security;
alter table public.providers                       enable row level security;
alter table public.availability_slots              enable row level security;
alter table public.appointments                    enable row level security;
alter table public.appointment_supporting_providers enable row level security;
alter table public.visit_notes                     enable row level security;
alter table public.appointment_events              enable row level security;

-- Privileges: strip everything, then grant SELECT back to signed-in users.
revoke all on all tables in schema public from public, anon, authenticated;
grant select on all tables in schema public to authenticated;

-- The timeline is append-only for everybody, including the service role.
revoke update, delete, truncate on public.appointment_events from public, anon, authenticated, service_role;

-- ------------------------------------------------------------------ policies
-- profiles: own row; front desk sees everybody.
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.app_role() = 'front_desk');

-- providers: any active user may read the provider directory (names only).
create policy providers_select on public.providers
  for select to authenticated
  using (public.app_role() is not null);

-- availability_slots
create policy slots_select on public.availability_slots
  for select to authenticated
  using (
    public.app_role() = 'front_desk'
    or (public.app_role() = 'provider' and provider_id = public.app_provider_id())
  );

-- appointments
create policy appointments_select on public.appointments
  for select to authenticated
  using (
    public.app_role() = 'front_desk'
    or (public.app_role() = 'provider' and public.provider_on_appointment(id))
  );

-- supporting providers
create policy asp_select on public.appointment_supporting_providers
  for select to authenticated
  using (
    public.app_role() = 'front_desk'
    or (public.app_role() = 'provider' and public.provider_on_appointment(appointment_id))
  );

-- visit notes
create policy notes_select on public.visit_notes
  for select to authenticated
  using (
    public.app_role() = 'front_desk'
    or (public.app_role() = 'provider' and public.provider_on_appointment(appointment_id))
  );

-- timeline
create policy events_select on public.appointment_events
  for select to authenticated
  using (
    public.app_role() = 'front_desk'
    or (public.app_role() = 'provider' and public.provider_on_appointment(appointment_id))
  );
