import { NextResponse, type NextRequest } from "next/server";
import { formatInTimeZone } from "date-fns-tz";
import { getSessionUser } from "@/lib/auth";
import { csvRow } from "@/lib/csv";
import { createClient } from "@/lib/supabase/server";
import { CLINIC_TZ, clinicRange } from "@/lib/time";
import { exportQuerySchema } from "@/lib/validation";
import { STATUS_LABEL } from "@/lib/status";

export const dynamic = "force-dynamic";

const HEADER = ["Provider", "Date", "Start", "End", "Slot status", "Patient name", "Appointment status"];

/** Streams one clinic day's schedule as CSV. Front desk only; re-checked here and in the RPC. */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (user.role !== "front_desk") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = exportQuerySchema.safeParse({
    date: request.nextUrl.searchParams.get("date"),
    providerId: request.nextUrl.searchParams.get("providerId") ?? undefined,
  });
  if (!parsed.success) return NextResponse.json({ error: "Invalid date or provider" }, { status: 400 });
  const { date, providerId } = parsed.data;

  const { from, to } = clinicRange(date, date);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_day_schedule", {
    p_from: from, p_to: to, p_provider_id: providerId === "all" ? null : providerId,
  });
  if (error) return NextResponse.json({ error: "Could not build the export" }, { status: 500 });

  const encoder = new TextEncoder();
  const rows = data ?? [];
  let i = 0;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode("\uFEFF" + csvRow(HEADER)));
    },
    pull(controller) {
      // Emit in chunks so large exports never build one giant string.
      const end = Math.min(i + 200, rows.length);
      let chunk = "";
      for (; i < end; i++) {
        const r = rows[i];
        chunk += csvRow([
          r.provider_name,
          formatInTimeZone(r.start_time, CLINIC_TZ, "yyyy-MM-dd"),
          formatInTimeZone(r.start_time, CLINIC_TZ, "HH:mm"),
          formatInTimeZone(r.end_time, CLINIC_TZ, "HH:mm"),
          r.slot_status,
          r.patient_name ?? "",
          r.appointment_status ? STATUS_LABEL[r.appointment_status] : "",
        ]);
      }
      if (chunk) controller.enqueue(encoder.encode(chunk));
      if (i >= rows.length) controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="schedule-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
