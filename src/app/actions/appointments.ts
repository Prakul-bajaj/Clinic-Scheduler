"use server";

import { runAction, unwrap } from "@/lib/actions";
import {
  appointmentIdSchema, bookSlotSchema, findSlotsSchema, reassignSchema,
  supportingSchema, transitionSchema,
} from "@/lib/validation";
import { addDaysStr, clinicToUtc } from "@/lib/time";
import { ActionError } from "@/lib/errors";
import type { AvailableSlotRow } from "@/types/database";

// ------------------------------------------------------------ front desk only
export async function findSlotsAction(input: unknown) {
  return runAction("front_desk", findSlotsSchema, input, async (d, { supabase }): Promise<AvailableSlotRow[]> => {
    const from = d.date ? clinicToUtc(d.date) : null;
    const to = d.date ? clinicToUtc(addDaysStr(d.date, d.days)) : null;
    return unwrap(await supabase.rpc("search_available_slots", {
      p_provider_id: d.providerId ?? null, p_from: from, p_to: to, p_limit: 200,
    }));
  });
}

export async function bookSlotAction(input: unknown) {
  return runAction("front_desk", bookSlotSchema, input, async (d, { supabase }) => {
    const appt = unwrap(await supabase.rpc("book_slot", {
      p_slot_id: d.slotId,
      p_patient_name: d.patientName,
      p_patient_phone: d.patientPhone || null,
      p_patient_notes: d.patientNotes || null,
    }));
    return { id: appt.id };
  });
}

export async function reassignAppointmentAction(input: unknown) {
  return runAction("front_desk", reassignSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("reassign_appointment", {
      p_appointment_id: d.appointmentId, p_new_provider_id: d.providerId, p_new_slot_id: d.slotId,
    }));
    return null;
  });
}

export async function addSupportingProviderAction(input: unknown) {
  return runAction("front_desk", supportingSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("add_supporting_provider", { p_appointment_id: d.appointmentId, p_provider_id: d.providerId }));
    return null;
  });
}

export async function removeSupportingProviderAction(input: unknown) {
  return runAction("front_desk", supportingSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("remove_supporting_provider", { p_appointment_id: d.appointmentId, p_provider_id: d.providerId }));
    return null;
  });
}

export async function dismissAlertAction(input: unknown) {
  return runAction("front_desk", appointmentIdSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("dismiss_alert", { p_appointment_id: d.appointmentId }));
    return null;
  });
}

// ---------------------------------------------------------------- both roles
// The database function decides who may make which move (see transition_appointment_status).
export async function transitionAppointmentAction(input: unknown) {
  return runAction(["front_desk", "provider"], transitionSchema, input, async (d, { supabase }) => {
    if (d.status === "cancelled" && !d.reason) throw new ActionError("A cancellation reason is required");
    unwrap(await supabase.rpc("transition_appointment_status", {
      p_appointment_id: d.appointmentId, p_new_status: d.status, p_reason: d.reason ?? null,
    }));
    return null;
  });
}
