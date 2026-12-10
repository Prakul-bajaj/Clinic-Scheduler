-- 0002_helpers_and_triggers.sql
-- Identity helpers (role always comes from public.profiles, never from JWT
-- user_metadata) and the database-level safeguards implemented as triggers.

-- ----------------------------------------------------------- identity helpers
create or replace function public.app_role()
returns public.user_role
language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create or replace function public.app_provider_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select p.id
  from public.providers p
  join public.profiles pr on pr.id = p.profile_id
  where pr.id = auth.uid() and pr.is_active
$$;

-- True when the caller is the scheduling or a supporting provider.
-- SECURITY DEFINER so RLS policies can call it without recursive policy checks.
create or replace function public.provider_on_appointment(p_appointment_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.appointments a
    where a.id = p_appointment_id
      and public.app_provider_id() is not null
      and (
        a.scheduling_provider_id = public.app_provider_id()
        or exists (
          select 1 from public.appointment_supporting_providers s
          where s.appointment_id = a.id and s.provider_id = public.app_provider_id()
        )
      )
  )
$$;

-- --------------------------------------------- 1. immutable activity timeline
create or replace function public.forbid_event_mutation()
returns trigger language plpgsql
as $$
begin
  raise exception 'The activity timeline is permanent: events cannot be edited or deleted'
    using errcode = '42501';
end;
$$;

create trigger appointment_events_no_update_delete
  before update or delete on public.appointment_events
  for each row execute function public.forbid_event_mutation();

create trigger appointment_events_no_truncate
  before truncate on public.appointment_events
  for each statement execute function public.forbid_event_mutation();

-- ----------------------------------------------- 4. booked slots are frozen
create or replace function public.guard_slot_update()
returns trigger language plpgsql
as $$
begin
  if old.status = 'booked' and new.status = 'booked' and (
       new.start_time  is distinct from old.start_time
    or new.end_time    is distinct from old.end_time
    or new.provider_id is distinct from old.provider_id
    or new.archived_at is distinct from old.archived_at
  ) then
    raise exception 'A booked slot cannot be edited or archived' using errcode = '23514';
  end if;

  if new.status = 'booked' and new.archived_at is not null then
    raise exception 'An archived slot cannot be booked' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger availability_slots_guard
  before update on public.availability_slots
  for each row execute function public.guard_slot_update();

-- ------------------------------------- 3. appointment status/identity guard
-- Status (and the booking identity columns) may only change inside one of our
-- RPCs, which set the transaction-local flag `app.rpc`. Even then only the
-- transitions of the lifecycle graph are accepted.
create or replace function public.guard_appointment_update()
returns trigger language plpgsql
as $$
declare
  in_rpc boolean := coalesce(current_setting('app.rpc', true), '') = 'on';
begin
  if not in_rpc and (
       new.status                 is distinct from old.status
    or new.slot_id                is distinct from old.slot_id
    or new.scheduling_provider_id is distinct from old.scheduling_provider_id
    or new.start_time             is distinct from old.start_time
    or new.end_time               is distinct from old.end_time
    or new.cancellation_reason    is distinct from old.cancellation_reason
  ) then
    raise exception 'Appointments can only be changed through the booking functions'
      using errcode = '42501';
  end if;

  if new.status is distinct from old.status and not (
       (old.status = 'requested'  and new.status in ('confirmed', 'cancelled'))
    or (old.status = 'confirmed'  and new.status in ('checked_in', 'no_show', 'cancelled'))
    or (old.status = 'checked_in' and new.status = 'completed')
  ) then
    raise exception 'Invalid status change from % to %', old.status, new.status
      using errcode = '23514';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger appointments_guard
  before update on public.appointments
  for each row execute function public.guard_appointment_update();

-- ---------------------------- supporting provider must not be the scheduler
create or replace function public.guard_supporting_provider()
returns trigger language plpgsql
as $$
begin
  if exists (
    select 1 from public.appointments a
    where a.id = new.appointment_id and a.scheduling_provider_id = new.provider_id
  ) then
    raise exception 'The scheduling provider cannot also be a supporting provider'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger asp_guard
  before insert or update on public.appointment_supporting_providers
  for each row execute function public.guard_supporting_provider();

-- ------------------------------------------------------------- visit notes
-- Only a provider who is on the appointment can author a note; the author and
-- the appointment of an existing note can never change.
create or replace function public.guard_visit_note()
returns trigger language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.appointments a
      where a.id = new.appointment_id
        and (
          a.scheduling_provider_id = new.author_provider_id
          or exists (
            select 1 from public.appointment_supporting_providers s
            where s.appointment_id = a.id and s.provider_id = new.author_provider_id
          )
        )
    ) then
      raise exception 'Only providers on this appointment can add visit notes'
        using errcode = '42501';
    end if;
  else
    if new.author_provider_id is distinct from old.author_provider_id
       or new.appointment_id is distinct from old.appointment_id then
      raise exception 'A visit note cannot be moved or re-attributed' using errcode = '42501';
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger visit_notes_guard
  before insert or update on public.visit_notes
  for each row execute function public.guard_visit_note();
