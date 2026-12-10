import { STATUS_COLOR, STATUS_LABEL } from "@/lib/status";
import { fmtDateTime } from "@/lib/time";
import type { AppointmentEventRow, AppointmentStatus, Json } from "@/types/database";

const label = (s: AppointmentStatus | null) => (s ? STATUS_LABEL[s] : "—");
const d = (details: Json) => (details && typeof details === "object" && !Array.isArray(details) ? details : {}) as Record<string, string | undefined>;

export function describeEvent(e: AppointmentEventRow): string {
  const x = d(e.details);
  switch (e.event_type) {
    case "booked": return `Appointment booked for ${x.patient_name ?? "patient"} (Requested)`;
    case "status_changed": return `Status changed from ${label(e.from_status)} to ${label(e.to_status)}`;
    case "cancelled": return `Cancelled (was ${label(e.from_status)}). Reason: ${x.reason ?? "—"}`;
    case "reassigned": return `Reassigned from ${x.from_provider_name} to ${x.to_provider_name}`;
    case "supporting_added": return `Added ${x.provider_name} as a supporting provider`;
    case "supporting_removed": return `Removed ${x.provider_name} as a supporting provider`;
    case "note_added": return "Added a visit note";
    case "note_edited": return "Edited a visit note";
    default: return e.event_type;
  }
}

/** Read-only, permanent activity log (the table is append-only at the database level). */
export function Timeline({ events, actorNames }: { events: AppointmentEventRow[]; actorNames: Record<string, string> }) {
  if (events.length === 0) return <p className="text-sm text-muted-foreground">No activity recorded.</p>;
  return (
    <ol className="relative space-y-5 border-l-2 border-secondary pl-6">
      {events.map((e) => (
        <li key={e.id} className="relative">
          <span
            className="absolute -left-[31px] top-1 size-3 rounded-full border-[3px] border-card bg-primary"
            style={e.to_status ? { backgroundColor: STATUS_COLOR[e.to_status] } : undefined}
          />
          <p className="text-sm font-medium">{describeEvent(e)}</p>
          <p className="text-xs text-muted-foreground">
            {actorNames[e.actor_id] ?? (e.actor_role === "front_desk" ? "Front desk" : "Provider")} · {fmtDateTime(e.created_at)}
          </p>
        </li>
      ))}
    </ol>
  );
}
