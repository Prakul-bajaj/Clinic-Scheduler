/** An error whose message is safe to show to the user. */
export class ActionError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 500 = 400,
  ) {
    super(message);
    this.name = "ActionError";
  }
}

type PgError = { message?: string; code?: string; details?: string | null };

const CONSTRAINT_MESSAGES: [RegExp, string][] = [
  [/slot_no_overlap/, "This provider already has a slot overlapping that time"],
  [/appointments_slot_unique/, "This slot is no longer available"],
  [/asp_pkey|appointment_supporting_providers_pkey/, "This provider is already a supporting provider on the appointment"],
  [/appt_cancel_reason/, "A cancellation reason is required"],
];

/**
 * Translate a Postgres/PostgREST error into a message fit for the UI.
 * Messages raised by our own RPCs (RAISE EXCEPTION) are already human-readable and are
 * passed through; raw driver/constraint errors are mapped or replaced by a generic text.
 */
export function friendlyDbError(error: PgError): ActionError {
  const msg = error.message ?? "";
  for (const [re, text] of CONSTRAINT_MESSAGES) if (re.test(msg)) return new ActionError(text, 409);

  const raw = /violates|permission denied|row-level security|duplicate key|syntax error|does not exist|invalid input|JWT|schema cache|could not find/i;
  if (raw.test(msg)) {
    if (/permission denied|row-level security|JWT/i.test(msg)) return new ActionError("You do not have permission to do that", 403);
    return new ActionError("That request could not be completed. Please check the details and try again.", 400);
  }

  switch (error.code) {
    case "42501": return new ActionError(msg || "You do not have permission to do that", 403);
    case "P0002": return new ActionError(msg || "Not found", 404);
    case "23505":
    case "23P01": return new ActionError(msg, 409);
    default: return new ActionError(msg || "Something went wrong. Please try again.", 400);
  }
}
