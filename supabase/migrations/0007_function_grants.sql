-- 0007_function_grants.sql
-- Supabase grants EXECUTE on new functions to anon/authenticated by default.
-- Reset that, then grant back only the functions clients are meant to call.
-- Keep this file LAST: re-run the revoke/grant block when adding functions.

revoke execute on all functions in schema public from public, anon, authenticated;

-- Helpers used inside RLS policies / invoker functions (evaluated as the caller).
grant execute on function public.app_role()                          to authenticated;
grant execute on function public.app_provider_id()                   to authenticated;
grant execute on function public.provider_on_appointment(uuid)       to authenticated;
grant execute on function public._alert_visible(public.appointment_status, timestamptz, timestamptz) to authenticated;

-- Public RPC surface (all require a signed-in, active user and re-check the role).
grant execute on function public.create_slot(uuid, timestamptz, int)                         to authenticated;
grant execute on function public.create_recurring_slots(uuid, date, date, int[], jsonb, int, text) to authenticated;
grant execute on function public.update_slot(uuid, timestamptz, int)                         to authenticated;
grant execute on function public.archive_slot(uuid)                                          to authenticated;
grant execute on function public.restore_slot(uuid, text)                                    to authenticated;
grant execute on function public.book_slot(uuid, text, text, text)                           to authenticated;
grant execute on function public.transition_appointment_status(uuid, public.appointment_status, text) to authenticated;
grant execute on function public.reassign_appointment(uuid, uuid, uuid)                      to authenticated;
grant execute on function public.add_supporting_provider(uuid, uuid)                         to authenticated;
grant execute on function public.remove_supporting_provider(uuid, uuid)                      to authenticated;
grant execute on function public.add_visit_note(uuid, text)                                  to authenticated;
grant execute on function public.update_visit_note(uuid, text)                               to authenticated;
grant execute on function public.dismiss_alert(uuid)                                         to authenticated;
grant execute on function public.search_appointments(text, uuid, public.appointment_status, timestamptz, timestamptz, text, text, int, int) to authenticated;
grant execute on function public.search_available_slots(uuid, timestamptz, timestamptz, int) to authenticated;
grant execute on function public.get_day_schedule(timestamptz, timestamptz, uuid)            to authenticated;
grant execute on function public.list_unconfirmed_alerts()                                   to authenticated;
grant execute on function public.count_unconfirmed_alerts()                                  to authenticated;
grant execute on function public.get_dashboard_stats(text)                                   to authenticated;
grant execute on function public.get_appointments_by_provider(timestamptz, timestamptz)      to authenticated;
grant execute on function public.get_appointments_by_status(timestamptz, timestamptz)        to authenticated;
grant execute on function public.get_weekly_no_show_rate(text, int)                          to authenticated;

-- service_role keeps its default EXECUTE (seed script / server-only admin use);
-- it still cannot update/delete/truncate the timeline (see 0003).
