-- 0005_rpc_appointments.sql
-- Booking, lifecycle, care-team, notes and alert-dismissal RPCs.
-- Every function runs in one transaction, so a status change and its timeline
-- entry either both commit or both roll back.

-- Internal: the single place that appends to the timeline.
create or replace function public._log_event(
  p_appointment_id uuid,
  p_event_type text,
  p_from public.appointment_status,
  p_to public.appointment_status,
  p_details jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.appointment_events
    (appointment_id, event_type, from_status, to_status, actor_id, actor_role, details)
  values
    (p_appointment_id, p_event_type, p_from, p_to, auth.uid(), public.app_role(),
     coalesce(p_details, '{}'::jsonb));
end;
$$;

-- Internal: require an active front-desk caller.
create or replace function public._require_front_desk()
returns void
language plpgsql stable security definer set search_path = public
as $$
begin
  if public.app_role() is distinct from 'front_desk' then
    raise exception 'Only front desk staff can perform this action' using errcode = '42501';
  end if;
end;
$$;

-- Internal: the "unconfirmed alert" visibility rule, evaluated on the DB clock.
-- Visible when: still requested, starts within the next 24h, and either never
-- dismissed or (we are within 1h of the start AND the dismissal happened before
-- that 1h mark -> the alert re-opens).
create or replace function public._alert_visible(
  p_status public.appointment_status,
  p_start timestamptz,
  p_dismissed_at timestamptz
) returns boolean
language sql stable
as $$
  select p_status = 'requested'
     and p_start > now()
     and p_start <= now() + interval '24 hours'
     and (
       p_dismissed_at is null
       or (now() >= p_start - interval '1 hour' and p_dismissed_at < p_start - interval '1 hour')
     )
$$;

-- --------------------------------------------------------------- book_slot
create or replace function public.book_slot(
  p_slot_id uuid,
  p_patient_name text,
  p_patient_phone text default null,
  p_patient_notes text default null
) returns public.appointments
language plpgsql security definer set search_path = public
as $$
declare
  v_slot public.availability_slots;
  v_appt public.appointments;
begin
  perform public._require_front_desk();

  if length(btrim(coalesce(p_patient_name, ''))) = 0 or length(p_patient_name) > 120 then
    raise exception 'Patient name is required (max 120 characters)' using errcode = '22023';
  end if;

  -- Row lock: concurrent bookings of the same slot serialise here; the loser
  -- re-reads the row after the winner commits and sees status = 'booked'.
  select * into v_slot from public.availability_slots where id = p_slot_id for update;
  if not found then
    raise exception 'Slot not found' using errcode = 'P0002';
  end if;
  if v_slot.archived_at is not null then
    raise exception 'This slot has been archived and can no longer be booked' using errcode = '23514';
  end if;
  if v_slot.status <> 'available' then
    raise exception 'This slot is no longer available' using errcode = '23505';
  end if;
  if v_slot.start_time <= now() then
    raise exception 'Cannot book a slot that has already started' using errcode = '22023';
  end if;

  begin
    insert into public.appointments
      (slot_id, scheduling_provider_id, patient_name, patient_phone, patient_notes,
       start_time, end_time, created_by)
    values
      (v_slot.id, v_slot.provider_id, btrim(p_patient_name), nullif(btrim(p_patient_phone), ''),
       nullif(btrim(p_patient_notes), ''), v_slot.start_time, v_slot.end_time, auth.uid())
    returning * into v_appt;
  exception when unique_violation then
    raise exception 'This slot is no longer available' using errcode = '23505';
  end;

  update public.availability_slots set status = 'booked' where id = v_slot.id;

  perform public._log_event(v_appt.id, 'booked', null, 'requested',
    jsonb_build_object('patient_name', v_appt.patient_name));
  return v_appt;
end;
$$;

-- --------------------------------------------- transition_appointment_status
create or replace function public.transition_appointment_status(
  p_appointment_id uuid,
  p_new_status public.appointment_status,
  p_reason text default null
) returns public.appointments
language plpgsql security definer set search_path = public
as $$
declare
  v_role public.user_role := public.app_role();
  v_appt public.appointments;
  v_old  public.appointment_status;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_label text;
begin
  if v_role is null then
    raise exception 'You must be signed in with an active account' using errcode = '42501';
  end if;

  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Appointment not found' using errcode = 'P0002';
  end if;
  v_old := v_appt.status;
  v_label := replace(v_old::text, '_', ' ');

  -- Who may do what.
  if v_role = 'provider' then
    if v_appt.scheduling_provider_id is distinct from public.app_provider_id() then
      if public.provider_on_appointment(v_appt.id) then
        raise exception 'Only the main scheduling provider can change the status of this appointment'
          using errcode = '42501';
      end if;
      raise exception 'Appointment not found' using errcode = 'P0002';
    end if;
    if p_new_status in ('requested', 'confirmed', 'cancelled') then
      raise exception 'Providers cannot confirm or cancel appointments; please ask the front desk'
        using errcode = '42501';
    end if;
  elsif p_new_status not in ('confirmed', 'cancelled') then
    raise exception 'Front desk staff can only confirm or cancel appointments; check-in, completion and no-show are recorded by the provider'
      using errcode = '42501';
  end if;

  -- Is the move itself legal from the current status?
  case p_new_status
    when 'confirmed' then
      if v_old <> 'requested' then
        raise exception 'Only a requested appointment can be confirmed (this one is %)', v_label
          using errcode = '23514';
      end if;
    when 'checked_in' then
      if v_old <> 'confirmed' then
        raise exception 'An appointment must be confirmed before the patient can be checked in (this one is %)', v_label
          using errcode = '23514';
      end if;
    when 'completed' then
      if v_old <> 'checked_in' then
        raise exception 'An appointment must be checked in before it can be completed (this one is %)', v_label
          using errcode = '23514';
      end if;
    when 'no_show' then
      if v_old <> 'confirmed' then
        raise exception 'Only a confirmed appointment can be marked as no-show (this one is %)', v_label
          using errcode = '23514';
      end if;
      if now() < v_appt.start_time then
        raise exception 'An appointment cannot be marked as no-show before its scheduled start time'
          using errcode = '23514';
      end if;
    when 'cancelled' then
      if v_old not in ('requested', 'confirmed') then
        raise exception 'Cancellation is only allowed before check-in (this appointment is already %)', v_label
          using errcode = '23514';
      end if;
      if v_reason is null then
        raise exception 'A cancellation reason is required' using errcode = '22023';
      end if;
    else
      raise exception 'Invalid target status' using errcode = '23514';
  end case;

  perform set_config('app.rpc', 'on', true);
  update public.appointments
     set status = p_new_status,
         cancellation_reason = case when p_new_status = 'cancelled' then v_reason else cancellation_reason end
   where id = v_appt.id
   returning * into v_appt;

  if p_new_status = 'cancelled' then
    update public.availability_slots set status = 'available' where id = v_appt.slot_id;
  end if;

  perform public._log_event(
    v_appt.id,
    case when p_new_status = 'cancelled' then 'cancelled' else 'status_changed' end,
    v_old, p_new_status,
    case when p_new_status = 'cancelled'
         then jsonb_build_object('reason', v_reason) else '{}'::jsonb end);
  return v_appt;
end;
$$;

-- ------------------------------------------------------ reassign_appointment
create or replace function public.reassign_appointment(
  p_appointment_id uuid,
  p_new_provider_id uuid,
  p_new_slot_id uuid
) returns public.appointments
language plpgsql security definer set search_path = public
as $$
declare
  v_appt public.appointments;
  v_slot public.availability_slots;
  v_old_provider public.providers;
  v_new_provider public.providers;
  v_old_slot_start timestamptz;
  v_old_slot_id uuid;
begin
  perform public._require_front_desk();

  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Appointment not found' using errcode = 'P0002';
  end if;
  if v_appt.status not in ('requested', 'confirmed') then
    raise exception 'Only requested or confirmed appointments can be reassigned (this one is %)',
      replace(v_appt.status::text, '_', ' ') using errcode = '23514';
  end if;
  if p_new_provider_id = v_appt.scheduling_provider_id then
    raise exception 'The appointment is already with this provider' using errcode = '23514';
  end if;

  select p.* into v_new_provider from public.providers p
    join public.profiles pr on pr.id = p.profile_id
   where p.id = p_new_provider_id and pr.is_active;
  if not found then
    raise exception 'The selected provider was not found or is inactive' using errcode = 'P0002';
  end if;
  select * into v_old_provider from public.providers where id = v_appt.scheduling_provider_id;

  select * into v_slot from public.availability_slots where id = p_new_slot_id for update;
  if not found then
    raise exception 'The selected slot was not found' using errcode = 'P0002';
  end if;
  if v_slot.provider_id <> p_new_provider_id then
    raise exception 'That slot does not belong to the selected provider' using errcode = '23514';
  end if;
  if v_slot.archived_at is not null or v_slot.status <> 'available' then
    raise exception 'That slot is no longer available' using errcode = '23505';
  end if;
  if v_slot.start_time <= now() then
    raise exception 'Cannot reassign to a slot that has already started' using errcode = '22023';
  end if;

  v_old_slot_id := v_appt.slot_id;
  select start_time into v_old_slot_start from public.availability_slots where id = v_old_slot_id;

  perform set_config('app.rpc', 'on', true);

  -- The new scheduling provider cannot also be a supporting provider.
  delete from public.appointment_supporting_providers
   where appointment_id = v_appt.id and provider_id = p_new_provider_id;

  update public.availability_slots set status = 'available' where id = v_old_slot_id;
  update public.availability_slots set status = 'booked'    where id = v_slot.id;

  update public.appointments
     set slot_id = v_slot.id,
         scheduling_provider_id = p_new_provider_id,
         start_time = v_slot.start_time,
         end_time = v_slot.end_time,
         dismissed_at = null,
         dismissed_by = null
   where id = v_appt.id
   returning * into v_appt;

  perform public._log_event(v_appt.id, 'reassigned', v_appt.status, v_appt.status,
    jsonb_build_object(
      'from_provider_id', v_old_provider.id, 'from_provider_name', v_old_provider.display_name,
      'to_provider_id', v_new_provider.id,   'to_provider_name', v_new_provider.display_name,
      'from_start_time', v_old_slot_start,   'to_start_time', v_slot.start_time));
  return v_appt;
end;
$$;

-- --------------------------------------------- supporting provider management
create or replace function public.add_supporting_provider(
  p_appointment_id uuid,
  p_provider_id uuid
) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_appt public.appointments;
  v_provider public.providers;
begin
  perform public._require_front_desk();

  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Appointment not found' using errcode = 'P0002';
  end if;
  if v_appt.status = 'cancelled' then
    raise exception 'Providers cannot be added to a cancelled appointment' using errcode = '23514';
  end if;
  if p_provider_id = v_appt.scheduling_provider_id then
    raise exception 'The scheduling provider cannot also be a supporting provider' using errcode = '23514';
  end if;

  select p.* into v_provider from public.providers p
    join public.profiles pr on pr.id = p.profile_id
   where p.id = p_provider_id and pr.is_active;
  if not found then
    raise exception 'Provider not found or inactive' using errcode = 'P0002';
  end if;

  begin
    insert into public.appointment_supporting_providers (appointment_id, provider_id, added_by)
    values (v_appt.id, p_provider_id, auth.uid());
  exception when unique_violation then
    raise exception 'This provider is already a supporting provider on the appointment' using errcode = '23505';
  end;

  perform public._log_event(v_appt.id, 'supporting_added', null, null,
    jsonb_build_object('provider_id', v_provider.id, 'provider_name', v_provider.display_name));
end;
$$;

create or replace function public.remove_supporting_provider(
  p_appointment_id uuid,
  p_provider_id uuid
) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_appt public.appointments;
  v_provider public.providers;
begin
  perform public._require_front_desk();

  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Appointment not found' using errcode = 'P0002';
  end if;

  delete from public.appointment_supporting_providers
   where appointment_id = v_appt.id and provider_id = p_provider_id;
  if not found then
    raise exception 'That provider is not a supporting provider on this appointment' using errcode = 'P0002';
  end if;

  select * into v_provider from public.providers where id = p_provider_id;
  perform public._log_event(v_appt.id, 'supporting_removed', null, null,
    jsonb_build_object('provider_id', v_provider.id, 'provider_name', v_provider.display_name));
end;
$$;

-- -------------------------------------------------------------- visit notes
create or replace function public.add_visit_note(p_appointment_id uuid, p_content text)
returns public.visit_notes
language plpgsql security definer set search_path = public
as $$
declare
  v_provider uuid := public.app_provider_id();
  v_appt public.appointments;
  v_note public.visit_notes;
begin
  if public.app_role() is distinct from 'provider' or v_provider is null then
    raise exception 'Only providers can write visit notes' using errcode = '42501';
  end if;
  if not public.provider_on_appointment(p_appointment_id) then
    raise exception 'Appointment not found' using errcode = 'P0002';
  end if;
  if length(btrim(coalesce(p_content, ''))) = 0 or length(p_content) > 10000 then
    raise exception 'A visit note must contain between 1 and 10000 characters' using errcode = '22023';
  end if;

  select * into v_appt from public.appointments where id = p_appointment_id;
  if v_appt.status = 'cancelled' then
    raise exception 'Visit notes cannot be added to a cancelled appointment' using errcode = '23514';
  end if;

  insert into public.visit_notes (appointment_id, author_provider_id, content)
  values (p_appointment_id, v_provider, btrim(p_content))
  returning * into v_note;

  perform public._log_event(p_appointment_id, 'note_added', null, null,
    jsonb_build_object('note_id', v_note.id, 'author_provider_id', v_provider));
  return v_note;
end;
$$;

create or replace function public.update_visit_note(p_note_id uuid, p_content text)
returns public.visit_notes
language plpgsql security definer set search_path = public
as $$
declare
  v_provider uuid := public.app_provider_id();
  v_note public.visit_notes;
begin
  if public.app_role() is distinct from 'provider' or v_provider is null then
    raise exception 'Only providers can edit visit notes' using errcode = '42501';
  end if;

  select * into v_note from public.visit_notes where id = p_note_id for update;
  if not found or not public.provider_on_appointment(v_note.appointment_id) then
    raise exception 'Visit note not found' using errcode = 'P0002';
  end if;
  if v_note.author_provider_id <> v_provider then
    raise exception 'Only the provider who wrote a note can edit it' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_content, ''))) = 0 or length(p_content) > 10000 then
    raise exception 'A visit note must contain between 1 and 10000 characters' using errcode = '22023';
  end if;

  update public.visit_notes set content = btrim(p_content)
   where id = p_note_id returning * into v_note;

  perform public._log_event(v_note.appointment_id, 'note_edited', null, null,
    jsonb_build_object('note_id', v_note.id, 'author_provider_id', v_provider));
  return v_note;
end;
$$;

-- -------------------------------------------------------------- dismiss_alert
create or replace function public.dismiss_alert(p_appointment_id uuid)
returns public.appointments
language plpgsql security definer set search_path = public
as $$
declare
  v_appt public.appointments;
begin
  perform public._require_front_desk();

  select * into v_appt from public.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Appointment not found' using errcode = 'P0002';
  end if;
  if not public._alert_visible(v_appt.status, v_appt.start_time, v_appt.dismissed_at) then
    raise exception 'This alert is no longer active' using errcode = '23514';
  end if;

  update public.appointments
     set dismissed_at = now(), dismissed_by = auth.uid()
   where id = v_appt.id returning * into v_appt;
  return v_appt;
end;
$$;
