"use server";

import { runAction, unwrap } from "@/lib/actions";
import {
  createSlotSchema, recurringSlotsSchema, slotIdSchema, updateSlotSchema,
} from "@/lib/validation";
import { CLINIC_TZ, clinicToUtc } from "@/lib/time";
import type { RecurringResult } from "@/types/database";

// Both roles may call these; the RPCs enforce "providers: own availability only".

export async function createSlotAction(input: unknown) {
  return runAction(["front_desk", "provider"], createSlotSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("create_slot", {
      p_provider_id: d.providerId,
      p_start_time: clinicToUtc(d.date, d.time),
      p_duration_minutes: d.durationMinutes,
    }));
    return null;
  });
}

export async function createRecurringSlotsAction(input: unknown) {
  return runAction(["front_desk", "provider"], recurringSlotsSchema, input, async (d, { supabase }) => {
    const result = unwrap(await supabase.rpc("create_recurring_slots", {
      p_provider_id: d.providerId,
      p_from_date: d.fromDate,
      p_to_date: d.toDate,
      p_weekdays: d.weekdays,
      p_blocks: d.blocks,
      p_duration_minutes: d.durationMinutes,
      p_timezone: CLINIC_TZ,
    }));
    return result as unknown as RecurringResult;
  });
}

export async function updateSlotAction(input: unknown) {
  return runAction(["front_desk", "provider"], updateSlotSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("update_slot", {
      p_slot_id: d.slotId,
      p_start_time: clinicToUtc(d.date, d.time),
      p_duration_minutes: d.durationMinutes,
    }));
    return null;
  });
}

export async function archiveSlotAction(input: unknown) {
  return runAction(["front_desk", "provider"], slotIdSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("archive_slot", { p_slot_id: d.slotId }));
    return null;
  });
}

export async function restoreSlotAction(input: unknown) {
  return runAction(["front_desk", "provider"], slotIdSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("restore_slot", { p_slot_id: d.slotId, p_timezone: CLINIC_TZ }));
    return null;
  });
}
