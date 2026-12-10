/**
 * Database types in the shape produced by `supabase gen types typescript`.
 * Regenerate against your project with `npm run gen:types` (see README) -
 * the file is checked in so the project builds without a live database.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type UserRole = "front_desk" | "provider";
export type SlotStatus = "available" | "booked";
export type AppointmentStatus = "requested" | "confirmed" | "checked_in" | "completed" | "no_show" | "cancelled";

type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };

export type ProfileRow = { id: string; full_name: string; role: UserRole; is_active: boolean; created_at: string };
export type ProviderRow = { id: string; profile_id: string; specialty: string; display_name: string; created_at: string };
export type SlotRow = {
  id: string; provider_id: string; start_time: string; end_time: string; status: SlotStatus;
  archived_at: string | null; created_by: string; created_at: string;
};
export type AppointmentRow = {
  id: string; slot_id: string; scheduling_provider_id: string; patient_name: string;
  patient_phone: string | null; patient_notes: string | null; status: AppointmentStatus;
  cancellation_reason: string | null; start_time: string; end_time: string;
  dismissed_at: string | null; dismissed_by: string | null; created_by: string;
  created_at: string; updated_at: string;
};
export type SupportingProviderRow = { appointment_id: string; provider_id: string; added_by: string; added_at: string };
export type VisitNoteRow = {
  id: string; appointment_id: string; author_provider_id: string; content: string;
  created_at: string; updated_at: string;
};
export type AppointmentEventRow = {
  id: number; appointment_id: string; event_type: string; from_status: AppointmentStatus | null;
  to_status: AppointmentStatus | null; actor_id: string; actor_role: UserRole; details: Json; created_at: string;
};

export type AppointmentListRow = {
  id: string; patient_name: string; patient_phone: string | null; provider_id: string; provider_name: string;
  specialty: string; start_time: string; end_time: string; status: AppointmentStatus;
  is_supporting: boolean; total_count: number;
};
export type AvailableSlotRow = {
  id: string; provider_id: string; provider_name: string; specialty: string; start_time: string; end_time: string;
};
export type DayScheduleRow = {
  provider_name: string; start_time: string; end_time: string; slot_status: SlotStatus;
  patient_name: string | null; appointment_status: AppointmentStatus | null;
};
export type AlertRow = {
  appointment_id: string; patient_name: string; patient_phone: string | null; provider_id: string;
  provider_name: string; start_time: string; end_time: string; dismissed_at: string | null; reappeared: boolean;
};
export type DashboardStats = {
  today_total: number; checked_in_now: number; no_shows_this_week: number; upcoming_confirmed: number;
};
export type RecurringResult = {
  created: { id: string; start_time: string; end_time: string }[];
  skipped: { start_time: string; end_time: string; reason: string }[];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow>;
      providers: Table<ProviderRow>;
      availability_slots: Table<SlotRow>;
      appointments: Table<AppointmentRow>;
      appointment_supporting_providers: Table<SupportingProviderRow>;
      visit_notes: Table<VisitNoteRow>;
      appointment_events: Table<AppointmentEventRow>;
    };
    Views: { [_ in never]: never };
    Functions: {
      create_slot: { Args: { p_provider_id: string; p_start_time: string; p_duration_minutes: number }; Returns: SlotRow };
      create_recurring_slots: {
        Args: {
          p_provider_id: string; p_from_date: string; p_to_date: string; p_weekdays: number[];
          p_blocks: Json; p_duration_minutes: number; p_timezone: string;
        };
        Returns: Json;
      };
      update_slot: { Args: { p_slot_id: string; p_start_time: string; p_duration_minutes: number }; Returns: SlotRow };
      archive_slot: { Args: { p_slot_id: string }; Returns: SlotRow };
      restore_slot: { Args: { p_slot_id: string; p_timezone?: string }; Returns: SlotRow };
      book_slot: {
        Args: { p_slot_id: string; p_patient_name: string; p_patient_phone?: string | null; p_patient_notes?: string | null };
        Returns: AppointmentRow;
      };
      transition_appointment_status: {
        Args: { p_appointment_id: string; p_new_status: AppointmentStatus; p_reason?: string | null };
        Returns: AppointmentRow;
      };
      reassign_appointment: {
        Args: { p_appointment_id: string; p_new_provider_id: string; p_new_slot_id: string };
        Returns: AppointmentRow;
      };
      add_supporting_provider: { Args: { p_appointment_id: string; p_provider_id: string }; Returns: undefined };
      remove_supporting_provider: { Args: { p_appointment_id: string; p_provider_id: string }; Returns: undefined };
      add_visit_note: { Args: { p_appointment_id: string; p_content: string }; Returns: VisitNoteRow };
      update_visit_note: { Args: { p_note_id: string; p_content: string }; Returns: VisitNoteRow };
      dismiss_alert: { Args: { p_appointment_id: string }; Returns: AppointmentRow };
      search_appointments: {
        Args: {
          p_search?: string | null; p_provider_id?: string | null; p_status?: AppointmentStatus | null;
          p_from?: string | null; p_to?: string | null; p_sort?: string; p_dir?: string;
          p_limit?: number; p_offset?: number;
        };
        Returns: AppointmentListRow[];
      };
      search_available_slots: {
        Args: { p_provider_id?: string | null; p_from?: string | null; p_to?: string | null; p_limit?: number };
        Returns: AvailableSlotRow[];
      };
      get_day_schedule: {
        Args: { p_from: string; p_to: string; p_provider_id?: string | null };
        Returns: DayScheduleRow[];
      };
      list_unconfirmed_alerts: { Args: Record<string, never>; Returns: AlertRow[] };
      count_unconfirmed_alerts: { Args: Record<string, never>; Returns: number };
      get_dashboard_stats: { Args: { p_timezone?: string }; Returns: Json };
      get_appointments_by_provider: {
        Args: { p_from?: string | null; p_to?: string | null };
        Returns: { provider_id: string; provider_name: string; total: number }[];
      };
      get_appointments_by_status: {
        Args: { p_from?: string | null; p_to?: string | null };
        Returns: { status: AppointmentStatus; total: number }[];
      };
      get_weekly_no_show_rate: {
        Args: { p_timezone?: string; p_weeks?: number };
        Returns: { week_start: string; total: number; no_shows: number; rate: number }[];
      };
    };
    Enums: {
      user_role: UserRole;
      slot_status: SlotStatus;
      appointment_status: AppointmentStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
