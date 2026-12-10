-- 0001_schema.sql
-- Extensions, enums, tables, constraints and indexes.

create extension if not exists btree_gist;

create type public.user_role as enum ('front_desk', 'provider');
create type public.slot_status as enum ('available', 'booked');
create type public.appointment_status as enum
  ('requested', 'confirmed', 'checked_in', 'completed', 'no_show', 'cancelled');

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (length(btrim(full_name)) > 0),
  role        public.user_role not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- --------------------------------------------------------------- providers
create table public.providers (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null unique references public.profiles (id) on delete cascade,
  specialty     text not null check (length(btrim(specialty)) > 0),
  display_name  text not null check (length(btrim(display_name)) > 0),
  created_at    timestamptz not null default now()
);

-- ------------------------------------------------------ availability_slots
create table public.availability_slots (
  id           uuid primary key default gen_random_uuid(),
  provider_id  uuid not null references public.providers (id),
  start_time   timestamptz not null,
  end_time     timestamptz not null,
  status       public.slot_status not null default 'available',
  archived_at  timestamptz,
  created_by   uuid not null references public.profiles (id),
  created_at   timestamptz not null default now(),
  constraint slot_end_after_start check (end_time > start_time),
  -- A provider can never have two ACTIVE (non-archived) slots that overlap.
  constraint slot_no_overlap exclude using gist (
    provider_id with =,
    tstzrange(start_time, end_time) with &&
  ) where (archived_at is null)
);
create index availability_slots_provider_idx on public.availability_slots (provider_id);
create index availability_slots_start_idx    on public.availability_slots (start_time);
create index availability_slots_status_idx   on public.availability_slots (status);
create index availability_slots_created_by_idx on public.availability_slots (created_by);

-- ------------------------------------------------------------ appointments
create table public.appointments (
  id                      uuid primary key default gen_random_uuid(),
  slot_id                 uuid not null references public.availability_slots (id),
  scheduling_provider_id  uuid not null references public.providers (id),
  patient_name            text not null check (length(btrim(patient_name)) > 0),
  patient_phone           text,
  patient_notes           text,
  status                  public.appointment_status not null default 'requested',
  cancellation_reason     text,
  start_time              timestamptz not null,
  end_time                timestamptz not null,
  dismissed_at            timestamptz,
  dismissed_by            uuid references public.profiles (id),
  created_by              uuid not null references public.profiles (id),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint appt_end_after_start check (end_time > start_time),
  constraint appt_cancel_reason check (
    status <> 'cancelled' or length(btrim(coalesce(cancellation_reason, ''))) > 0
  )
);
-- One live appointment per slot. Cancelled appointments keep their slot_id for
-- history, but the slot is released, so it may be booked again.
create unique index appointments_slot_unique
  on public.appointments (slot_id) where status <> 'cancelled';
create index appointments_slot_idx      on public.appointments (slot_id);
create index appointments_provider_idx  on public.appointments (scheduling_provider_id);
create index appointments_start_idx     on public.appointments (start_time);
create index appointments_status_idx    on public.appointments (status);
create index appointments_name_idx      on public.appointments (lower(patient_name));
create index appointments_created_by_idx on public.appointments (created_by);

-- ------------------------------------------- appointment_supporting_providers
create table public.appointment_supporting_providers (
  appointment_id  uuid not null references public.appointments (id) on delete cascade,
  provider_id     uuid not null references public.providers (id),
  added_by        uuid not null references public.profiles (id),
  added_at        timestamptz not null default now(),
  primary key (appointment_id, provider_id)
);
create index asp_provider_idx on public.appointment_supporting_providers (provider_id);

-- ------------------------------------------------------------- visit_notes
create table public.visit_notes (
  id                  uuid primary key default gen_random_uuid(),
  appointment_id      uuid not null references public.appointments (id),
  author_provider_id  uuid not null references public.providers (id),
  content             text not null check (length(btrim(content)) > 0),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index visit_notes_appointment_idx on public.visit_notes (appointment_id, created_at);
create index visit_notes_author_idx      on public.visit_notes (author_provider_id);

-- ------------------------------------------------------ appointment_events
create table public.appointment_events (
  id              bigint generated always as identity primary key,
  appointment_id  uuid not null references public.appointments (id),
  event_type      text not null,
  from_status     public.appointment_status,
  to_status       public.appointment_status,
  actor_id        uuid not null references public.profiles (id),
  actor_role      public.user_role not null,
  details         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index appointment_events_appt_idx  on public.appointment_events (appointment_id, created_at);
create index appointment_events_actor_idx on public.appointment_events (actor_id);
