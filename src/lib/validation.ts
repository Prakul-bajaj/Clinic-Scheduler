import { z } from "zod";

/** Shared by the forms (client) and the Server Actions (server). */
export const uuid = z.string().uuid("Invalid identifier");
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date");
export const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a valid time");
export const duration = z
  .number({ error: "Enter a duration in minutes" })
  .int("Duration must be a whole number")
  .min(5, "Minimum duration is 5 minutes")
  .max(480, "Maximum duration is 8 hours");

export const appointmentStatus = z.enum(["requested", "confirmed", "checked_in", "completed", "no_show", "cancelled"]);

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(254),
  password: z.string().min(1, "Enter your password").max(200),
});

export const createSlotSchema = z.object({
  providerId: uuid, date: dateStr, time: timeStr, durationMinutes: duration,
});
export const updateSlotSchema = z.object({
  slotId: uuid, date: dateStr, time: timeStr, durationMinutes: duration,
});
export const slotIdSchema = z.object({ slotId: uuid });

const block = z
  .object({ start: timeStr, end: timeStr })
  .refine((b) => b.end > b.start, { message: "Each time block must end after it starts", path: ["end"] });

export const recurringSlotsSchema = z
  .object({
    providerId: uuid,
    fromDate: dateStr,
    toDate: dateStr,
    weekdays: z.array(z.number().int().min(1).max(7)).min(1, "Select at least one weekday"),
    blocks: z.array(block).min(1, "Add at least one time block").max(6, "At most 6 time blocks"),
    durationMinutes: duration,
  })
  .refine((v) => v.toDate >= v.fromDate, { message: "The end date must be on or after the start date", path: ["toDate"] })
  .refine(
    (v) => (Date.parse(v.toDate) - Date.parse(v.fromDate)) / 86_400_000 + 1 <= 90,
    { message: "The date range cannot exceed 90 days", path: ["toDate"] },
  );

export const findSlotsSchema = z.object({
  providerId: uuid.optional(),
  date: dateStr.optional(),
  days: z.number().int().min(1).max(30).default(7),
});

export const bookSlotSchema = z.object({
  slotId: uuid,
  patientName: z.string().trim().min(1, "Enter the patient's name").max(120, "Name is too long"),
  patientPhone: z.string().trim().max(30, "Phone number is too long").optional().or(z.literal("")),
  patientNotes: z.string().trim().max(500, "Notes are too long").optional().or(z.literal("")),
});

export const transitionSchema = z.object({
  appointmentId: uuid,
  status: appointmentStatus,
  reason: z.string().trim().max(500, "Reason is too long").optional(),
});
export const cancelReasonSchema = z.object({
  reason: z.string().trim().min(1, "A cancellation reason is required").max(500, "Reason is too long"),
});

export const reassignSchema = z.object({ appointmentId: uuid, providerId: uuid, slotId: uuid });
export const supportingSchema = z.object({ appointmentId: uuid, providerId: uuid });
export const appointmentIdSchema = z.object({ appointmentId: uuid });

const noteContent = z.string().trim().min(1, "Write something first").max(10_000, "Note is too long");
export const addNoteSchema = z.object({ appointmentId: uuid, content: noteContent });
export const updateNoteSchema = z.object({ noteId: uuid, content: noteContent });
export const noteFormSchema = z.object({ content: noteContent });

/** Query-string filters of the appointments list. Invalid values fall back to defaults. */
export const appointmentsQuerySchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  provider: uuid.optional().catch(undefined),
  status: appointmentStatus.optional().catch(undefined),
  from: dateStr.optional().catch(undefined),
  to: dateStr.optional().catch(undefined),
  sort: z.enum(["start_time", "status", "provider"]).catch("start_time"),
  dir: z.enum(["asc", "desc"]).catch("asc"),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export const PAGE_SIZE = 15;

export const exportQuerySchema = z.object({ date: dateStr, providerId: z.union([uuid, z.literal("all")]).default("all") });
