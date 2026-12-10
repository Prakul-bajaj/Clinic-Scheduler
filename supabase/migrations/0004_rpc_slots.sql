-- 0004_rpc_slots.sql
-- Availability management RPCs. All are SECURITY DEFINER with explicit role
-- checks; the caller identity comes from auth.uid(), never from a parameter.

-- Internal: authorise the caller to manage a provider's availability.
create or replace function public._assert_can_manage_provider(p_provider_id uuid)
returns public.user_role
language plpgsql stable security definer set search_path = public
as $$
declare
  v_role public.user_role := public.app_role();
begin
  if v_role is null then
    raise exception 'You must be signed in with an active account' using errcode = '42501';
  end if;
  if v_role = 'provider' and p_provider_id is distinct from public.app_provider_id() then
    raise exception 'Providers can only manage their own availability' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.providers p
    join public.profiles pr on pr.id = p.profile_id
    where p.id = p_provider_id and pr.is_active
  ) then
    raise exception 'Provider not found or inactive' using errcode = 'P0002';
  end if;
  return v_role;
end;
$$;

-- ------------------------------------------------------------- create_slot
create or replace function public.create_slot(
  p_provider_id uuid,
  p_start_time timestamptz,
  p_duration_minutes int
) returns public.availability_slots
language plpgsql security definer set search_path = public
as $$
declare
  v_slot public.availability_slots;
begin
  perform public._assert_can_manage_provider(p_provider_id);

  if p_duration_minutes is null or p_duration_minutes not between 5 and 480 then
    raise exception 'Duration must be between 5 and 480 minutes' using errcode = '22023';
  end if;
  if p_start_time is null or p_start_time <= now() then
    raise exception 'Cannot create a slot that starts in the past' using errcode = '22023';
  end if;

  begin
    insert into public.availability_slots (provider_id, start_time, end_time, created_by)
    values (p_provider_id, p_start_time,
            p_start_time + make_interval(mins => p_duration_minutes), auth.uid())
    returning * into v_slot;
  exception when exclusion_violation then
    raise exception 'This provider already has a slot overlapping that time' using errcode = '23P01';
  end;
  return v_slot;
end;
$$;

-- ---------------------------------------------------- create_recurring_slots
-- p_weekdays: ISO weekday numbers (1 = Monday ... 7 = Sunday).
-- p_blocks:   [{"start": "09:00", "end": "12:00"}, ...] in the clinic timezone.
-- Returns {"created": [...], "skipped": [{start_time,end_time,reason}, ...]}.
create or replace function public.create_recurring_slots(
  p_provider_id uuid,
  p_from_date date,
  p_to_date date,
  p_weekdays int[],
  p_blocks jsonb,
  p_duration_minutes int,
  p_timezone text
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  c_max_days  constant int := 90;
  c_max_slots constant int := 500;
  v_dur       interval;
  v_day       date;
  v_block     jsonb;
  v_bs        timestamptz;
  v_be        timestamptz;
  v_s         timestamptz;
  v_e         timestamptz;
  v_days      int;
  v_per_day   int := 0;
  v_conflict  record;
  v_slot      public.availability_slots;
  v_created   jsonb := '[]'::jsonb;
  v_skipped   jsonb := '[]'::jsonb;
begin
  perform public._assert_can_manage_provider(p_provider_id);

  if p_duration_minutes is null or p_duration_minutes not between 5 and 480 then
    raise exception 'Duration must be between 5 and 480 minutes' using errcode = '22023';
  end if;
  if p_from_date is null or p_to_date is null or p_to_date < p_from_date then
    raise exception 'The end date must be on or after the start date' using errcode = '22023';
  end if;
  if p_to_date - p_from_date + 1 > c_max_days then
    raise exception 'The date range cannot exceed % days', c_max_days using errcode = '22023';
  end if;
  if p_weekdays is null or cardinality(p_weekdays) = 0
     or exists (select 1 from unnest(p_weekdays) w where w not between 1 and 7) then
    raise exception 'Select at least one weekday (1-7)' using errcode = '22023';
  end if;
  if p_blocks is null or jsonb_typeof(p_blocks) <> 'array'
     or jsonb_array_length(p_blocks) not between 1 and 6 then
    raise exception 'Provide between 1 and 6 time blocks' using errcode = '22023';
  end if;
  perform now() at time zone p_timezone;  -- raises on an unknown timezone

  v_dur := make_interval(mins => p_duration_minutes);

  -- Validate blocks and compute how many slots one day would produce.
  for v_block in select * from jsonb_array_elements(p_blocks) loop
    if (v_block->>'start')::time >= (v_block->>'end')::time then
      raise exception 'Each time block must end after it starts' using errcode = '22023';
    end if;
    v_per_day := v_per_day + floor(
      extract(epoch from ((v_block->>'end')::time - (v_block->>'start')::time)) / 60
      / p_duration_minutes)::int;
  end loop;

  select count(*) into v_days
  from generate_series(p_from_date, p_to_date, interval '1 day') d
  where extract(isodow from d)::int = any (p_weekdays);

  if v_days * v_per_day > c_max_slots then
    raise exception 'This pattern would generate % slots; the limit is % per batch. Narrow the date range or time blocks.',
      v_days * v_per_day, c_max_slots using errcode = '22023';
  end if;

  v_day := p_from_date;
  while v_day <= p_to_date loop
    if extract(isodow from v_day)::int = any (p_weekdays) then
      for v_block in select * from jsonb_array_elements(p_blocks) loop
        v_bs := (v_day + (v_block->>'start')::time) at time zone p_timezone;
        v_be := (v_day + (v_block->>'end')::time)   at time zone p_timezone;
        v_s := v_bs;
        while v_s + v_dur <= v_be loop
          v_e := v_s + v_dur;

          if v_s <= now() then
            v_skipped := v_skipped || jsonb_build_object(
              'start_time', v_s, 'end_time', v_e, 'reason', 'Start time is in the past');
          else
            select s.status, s.start_time, s.end_time into v_conflict
            from public.availability_slots s
            where s.provider_id = p_provider_id and s.archived_at is null
              and tstzrange(s.start_time, s.end_time) && tstzrange(v_s, v_e)
            limit 1;

            if found then
              v_skipped := v_skipped || jsonb_build_object(
                'start_time', v_s, 'end_time', v_e,
                'reason', case when v_conflict.status = 'booked'
                  then 'Overlaps an existing booked slot'
                  else 'Overlaps an existing available slot' end);
            else
              begin
                insert into public.availability_slots (provider_id, start_time, end_time, created_by)
                values (p_provider_id, v_s, v_e, auth.uid())
                returning * into v_slot;
                v_created := v_created || jsonb_build_object(
                  'id', v_slot.id, 'start_time', v_slot.start_time, 'end_time', v_slot.end_time);
              exception when exclusion_violation then
                v_skipped := v_skipped || jsonb_build_object(
                  'start_time', v_s, 'end_time', v_e,
                  'reason', 'Overlaps a slot created at the same moment');
              end;
            end if;
          end if;

          v_s := v_e;
        end loop;
      end loop;
    end if;
    v_day := v_day + 1;
  end loop;

  return jsonb_build_object('created', v_created, 'skipped', v_skipped);
end;
$$;

-- ------------------------------------------------------------- update_slot
create or replace function public.update_slot(
  p_slot_id uuid,
  p_start_time timestamptz,
  p_duration_minutes int
) returns public.availability_slots
language plpgsql security definer set search_path = public
as $$
declare
  v_slot public.availability_slots;
begin
  select * into v_slot from public.availability_slots where id = p_slot_id for update;
  if not found then
    raise exception 'Slot not found' using errcode = 'P0002';
  end if;
  perform public._assert_can_manage_provider(v_slot.provider_id);

  if v_slot.status = 'booked' then
    raise exception 'A booked slot cannot be edited. Cancel its appointment first to release the slot.'
      using errcode = '23514';
  end if;
  if v_slot.archived_at is not null then
    raise exception 'An archived slot cannot be edited. Restore it first.' using errcode = '23514';
  end if;
  if p_duration_minutes is null or p_duration_minutes not between 5 and 480 then
    raise exception 'Duration must be between 5 and 480 minutes' using errcode = '22023';
  end if;
  if p_start_time is null or p_start_time <= now() then
    raise exception 'A slot cannot be moved into the past' using errcode = '22023';
  end if;

  begin
    update public.availability_slots
       set start_time = p_start_time,
           end_time   = p_start_time + make_interval(mins => p_duration_minutes)
     where id = p_slot_id
     returning * into v_slot;
  exception when exclusion_violation then
    raise exception 'This provider already has a slot overlapping that time' using errcode = '23P01';
  end;
  return v_slot;
end;
$$;

-- ------------------------------------------------------------ archive_slot
create or replace function public.archive_slot(p_slot_id uuid)
returns public.availability_slots
language plpgsql security definer set search_path = public
as $$
declare
  v_slot public.availability_slots;
begin
  select * into v_slot from public.availability_slots where id = p_slot_id for update;
  if not found then
    raise exception 'Slot not found' using errcode = 'P0002';
  end if;
  perform public._assert_can_manage_provider(v_slot.provider_id);

  if v_slot.status = 'booked' then
    raise exception 'A booked slot cannot be archived. Cancel its appointment first to release the slot.'
      using errcode = '23514';
  end if;
  if v_slot.archived_at is not null then
    raise exception 'This slot is already archived' using errcode = '23514';
  end if;

  update public.availability_slots set archived_at = now()
   where id = p_slot_id returning * into v_slot;
  return v_slot;
end;
$$;

-- ----------------------------------------------------------- restore_slot
create or replace function public.restore_slot(p_slot_id uuid, p_timezone text default 'UTC')
returns public.availability_slots
language plpgsql security definer set search_path = public
as $$
declare
  v_slot public.availability_slots;
  v_other public.availability_slots;
begin
  select * into v_slot from public.availability_slots where id = p_slot_id for update;
  if not found then
    raise exception 'Slot not found' using errcode = 'P0002';
  end if;
  perform public._assert_can_manage_provider(v_slot.provider_id);

  if v_slot.archived_at is null then
    raise exception 'This slot is not archived' using errcode = '23514';
  end if;

  begin
    update public.availability_slots set archived_at = null
     where id = p_slot_id returning * into v_slot;
  exception when exclusion_violation then
    select * into v_other from public.availability_slots s
     where s.provider_id = v_slot.provider_id and s.archived_at is null and s.id <> v_slot.id
       and tstzrange(s.start_time, s.end_time) && tstzrange(v_slot.start_time, v_slot.end_time)
     limit 1;
    raise exception 'Cannot restore this slot: it now overlaps another active slot (% to %) for the same provider',
      to_char(v_other.start_time at time zone p_timezone, 'DD Mon YYYY HH24:MI'),
      to_char(v_other.end_time   at time zone p_timezone, 'HH24:MI')
      using errcode = '23P01';
  end;
  return v_slot;
end;
$$;
