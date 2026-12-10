"use server";

import { runAction, unwrap } from "@/lib/actions";
import { addNoteSchema, updateNoteSchema } from "@/lib/validation";

export async function addVisitNoteAction(input: unknown) {
  return runAction("provider", addNoteSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("add_visit_note", { p_appointment_id: d.appointmentId, p_content: d.content }));
    return null;
  });
}

export async function updateVisitNoteAction(input: unknown) {
  return runAction("provider", updateNoteSchema, input, async (d, { supabase }) => {
    unwrap(await supabase.rpc("update_visit_note", { p_note_id: d.noteId, p_content: d.content }));
    return null;
  });
}
