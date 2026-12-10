-- 0006_rpc_reads.sql
-- Read-side RPCs. These are SECURITY INVOKER on purpose: Row Level Security
-- decides what the caller can see, so a provider automatically gets numbers and
-- rows scoped to their own appointments.

-- ---------------------------------------------------------- search_appointments
create or replace function public.search_appointments(
  p_search text default null,
  p_provider_id uuid default null,
  p_status public.appointment_status default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_sort text default 'start_time',
  p_dir text default 'asc',
  p_limit int default 20,
  p_offset int default 0
) returns table (
  id uuid,
  patient_name text,
  patient_phone text,
  provider_id uuid,
  provider_name text,
  specialty text,
  start_time timestamptz,
  end_time timestamptz,
  status public.appointment_status,
  is_supporting boolean,
  total_count bigint
)
language plpgsql stable security invoker set search_path = public
as $$
declare
  v_pattern text;
  v_order   text;
  v_dir     text;
begin
  if public.app_role() is null then
    raise exception 'You must be signed in with an active account' using errcode = '42501';
  end if;

  -- Escape LIKE wildcards in the user's text so it is matched literally.
  if nullif(btrim(coalesce(p_search, '')), '') is not null then
    v_pattern := '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  -- Whitelisted ORDER BY: user input never reaches the SQL text.
  v_order := case p_sort
               when 'status'   then 'a.status'
               when 'provider' then 'pr.display_name'
               else 'a.start_time'
             end;
  v_dir := case when lower(coalesce(p_dir, '')) = 'desc' then 'desc' else 'asc' end;

  return query execute format($q$
    select a.id, a.patient_name, a.patient_phone, a.scheduling_provider_id,
           pr.display_name, pr.specialty, a.start_time, a.end_time, a.status,
           exists (
             select 1 from public.appointment_supporting_providers s
             where s.appointment_id = a.id and s.provider_id = public.app_provider_id()
           ),
           count(*) over ()
    from public.appointments a
    join public.providers pr on pr.id = a.scheduling_provider_id
    where ($1 is null or a.patient_name ilike $1)
      and ($2 is null or a.scheduling_provider_id = $2)
      and ($3 is null or a.status = $3)
      and ($4 is null or a.start_time >= $4)
      and ($5 is null or a.start_time <  $5)
    order by %s %s, a.start_time asc, a.id
    limit $6 offset $7
  $q$, v_order, v_dir)
  using v_pattern, p_provider_id, p_status, p_from, p_to,
        least(greatest(coalesce(p_limit, 20), 1), 100), greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- ------------------------------------------------------ search_available_slots
create or replace function public.search_available_slots(
  p_provider_id uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit int default 100
) returns table (
  id uuid,
  provider_id uuid,
  provider_name text,
  specialty text,
  start_time timestamptz,
  end_time timestamptz
)
language sql stable security invoker set search_path = public
as $$
  select s.id, s.provider_id, pr.display_name, pr.specialty, s.start_time, s.end_time
  from public.availability_slots s
  join public.providers pr on pr.id = s.provider_id
  where s.status = 'available'
    and s.archived_at is null
    and s.start_time > now()
    and (p_provider_id is null or s.provider_id = p_provider_id)
    and (p_from is null or s.start_time >= p_from)
    and (p_to   is null or s.start_time <  p_to)
  order by s.start_time, pr.display_name
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
$$;

-- ------------------------------------------------------------ get_day_schedule
-- Used by the CSV export. p_from/p_to are the day's boundaries (computed by the
-- server in the clinic timezone). Front desk only.
create or replace function public.get_day_schedule(
  p_from timestamptz,
  p_to timestamptz,
  p_provider_id uuid default null
) returns table (
  provider_name text,
  start_time timestamptz,
  end_time timestamptz,
  slot_status public.slot_status,
  patient_name text,
  appointment_status public.appointment_status
)
language plpgsql stable security invoker set search_path = public
as $$
begin
  if public.app_role() is distinct from 'front_desk' then
    raise exception 'Only front desk staff can export schedules' using errcode = '42501';
  end if;
  return query
    select pr.display_name, s.start_time, s.end_time, s.status, a.patient_name, a.status
    from public.availability_slots s
    join public.providers pr on pr.id = s.provider_id
    left join public.appointments a on a.slot_id = s.id and a.status <> 'cancelled'
    where s.archived_at is null
      and s.start_time >= p_from and s.start_time < p_to
      and (p_provider_id is null or s.provider_id = p_provider_id)
    order by pr.display_name, s.start_time;
end;
$$;

-- ----------------------------------------------------------- unconfirmed alerts
create or replace function public.list_unconfirmed_alerts()
returns table (
  appointment_id uuid,
  patient_name text,
  patient_phone text,
  provider_id uuid,
  provider_name text,
  start_time timestamptz,
  end_time timestamptz,
  dismissed_at timestamptz,
  reappeared boolean
)
language plpgsql stable security invoker set search_path = public
as $$
begin
  if public.app_role() is distinct from 'front_desk' then
    raise exception 'Only front desk staff can view alerts' using errcode = '42501';
  end if;
  return query
    select a.id, a.patient_name, a.patient_phone, a.scheduling_provider_id, pr.display_name,
           a.start_time, a.end_time, a.dismissed_at, a.dismissed_at is not null
    from public.appointments a
    join public.providers pr on pr.id = a.scheduling_provider_id
    where public._alert_visible(a.status, a.start_time, a.dismissed_at)
    order by a.start_time;
end;
$$;

create or replace function public.count_unconfirmed_alerts()
returns int
language sql stable security invoker set search_path = public
as $$
  select count(*)::int from public.list_unconfirmed_alerts()
$$;

-- -------------------------------------------------------------- dashboard stats
create or replace function public.get_dashboard_stats(p_timezone text default 'UTC')
returns jsonb
language plpgsql stable security invoker set search_path = public
as $$
declare
  v_local_now  timestamp := now() at time zone p_timezone;
  v_day_start  timestamptz := date_trunc('day',  v_local_now) at time zone p_timezone;
  v_day_end    timestamptz := (date_trunc('day',  v_local_now) + interval '1 day')  at time zone p_timezone;
  v_week_start timestamptz := date_trunc('week', v_local_now) at time zone p_timezone;
  v_week_end   timestamptz := (date_trunc('week', v_local_now) + interval '1 week') at time zone p_timezone;
begin
  if public.app_role() is null then
    raise exception 'You must be signed in with an active account' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today_total', (select count(*) from public.appointments a
                     where a.status <> 'cancelled' and a.start_time >= v_day_start and a.start_time < v_day_end),
    'checked_in_now', (select count(*) from public.appointments a where a.status = 'checked_in'),
    'no_shows_this_week', (select count(*) from public.appointments a
                            where a.status = 'no_show' and a.start_time >= v_week_start and a.start_time < v_week_end),
    'upcoming_confirmed', (select count(*) from public.appointments a
                            where a.status = 'confirmed' and a.start_time > now())
  );
end;
$$;

create or replace function public.get_appointments_by_provider(
  p_from timestamptz default null,
  p_to timestamptz default null
) returns table (provider_id uuid, provider_name text, total bigint)
language sql stable security invoker set search_path = public
as $$
  select pr.id, pr.display_name, count(a.id)
  from public.providers pr
  left join public.appointments a
    on a.scheduling_provider_id = pr.id
   and a.status <> 'cancelled'
   and (p_from is null or a.start_time >= p_from)
   and (p_to   is null or a.start_time <  p_to)
  group by pr.id, pr.display_name
  order by pr.display_name
$$;

create or replace function public.get_appointments_by_status(
  p_from timestamptz default null,
  p_to timestamptz default null
) returns table (status public.appointment_status, total bigint)
language sql stable security invoker set search_path = public
as $$
  select st.s, count(a.id)
  from unnest(enum_range(null::public.appointment_status)) as st(s)
  left join public.appointments a
    on a.status = st.s
   and (p_from is null or a.start_time >= p_from)
   and (p_to   is null or a.start_time <  p_to)
  group by st.s
  order by st.s
$$;

-- No-show rate per clinic-local ISO week (Mon-Sun) for the last p_weeks weeks.
-- rate = no-shows / non-cancelled appointments whose start time has passed.
create or replace function public.get_weekly_no_show_rate(
  p_timezone text default 'UTC',
  p_weeks int default 8
) returns table (week_start date, total bigint, no_shows bigint, rate numeric)
language sql stable security invoker set search_path = public
as $$
  with weeks as (
    select date_trunc('week', now() at time zone p_timezone)
           - (g * interval '1 week') as ws
    from generate_series(0, greatest(p_weeks, 1) - 1) g
  )
  select w.ws::date,
         count(a.id) filter (where a.status <> 'cancelled' and a.start_time < now()),
         count(a.id) filter (where a.status = 'no_show'),
         coalesce(round(
           100.0 * count(a.id) filter (where a.status = 'no_show')
           / nullif(count(a.id) filter (where a.status <> 'cancelled' and a.start_time < now()), 0), 1), 0)
  from weeks w
  left join public.appointments a
    on a.start_time >= (w.ws at time zone p_timezone)
   and a.start_time <  ((w.ws + interval '1 week') at time zone p_timezone)
  group by w.ws
  order by w.ws
$$;
