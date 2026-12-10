import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ExportForm } from "@/components/availability/export-form";
import { SlotActions } from "@/components/availability/slot-actions";
import { CreateSlotForm, RecurringSlotsForm } from "@/components/availability/slot-forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/status";
import {
  addDaysStr, clinicRange, fmtDate, fmtDayKey, fmtRange, fmtTime, todayInClinic, weekStartOf,
} from "@/lib/time";
import type { AppointmentRow, SlotRow } from "@/types/database";

/**
 * Shared by the front-desk (any provider) and provider (self only) availability pages.
 * Reads go through RLS, so a provider can only ever load their own slots.
 */
export async function AvailabilityManager({
  providerId, role, basePath, weekParam, providers,
}: {
  providerId: string;
  role: "front_desk" | "provider";
  basePath: string;
  weekParam?: string;
  providers?: { id: string; name: string }[];
}) {
  const supabase = await createClient();
  const today = todayInClinic();
  const weekStart = weekStartOf(/^\d{4}-\d{2}-\d{2}$/.test(weekParam ?? "") ? weekParam! : today);
  const { from, to } = clinicRange(weekStart, addDaysStr(weekStart, 6));

  const [slotsRes, apptsRes] = await Promise.all([
    supabase.from("availability_slots").select("*").eq("provider_id", providerId)
      .gte("start_time", from).lt("start_time", to).order("start_time"),
    supabase.from("appointments").select("id, slot_id, patient_name, status")
      .eq("scheduling_provider_id", providerId).gte("start_time", from).lt("start_time", to).neq("status", "cancelled"),
  ]);
  const slots = unwrap(slotsRes) as SlotRow[];
  const appts = new Map(
    (unwrap(apptsRes) as Pick<AppointmentRow, "id" | "slot_id" | "patient_name" | "status">[]).map((a) => [a.slot_id, a]),
  );

  const days = new Map<string, SlotRow[]>();
  for (const s of slots) {
    const key = fmtDayKey(s.start_time);
    days.set(key, [...(days.get(key) ?? []), s]);
  }
  const apptBase = role === "front_desk" ? "/frontdesk/appointments" : "/provider/appointments";
  const weekHref = (d: string) => `${basePath}?week=${d}`;

  return (
    <div className="space-y-6">
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <CreateSlotForm providerId={providerId} today={today} />
        <RecurringSlotsForm providerId={providerId} today={today} />
      </div>
      {role === "front_desk" && providers ? <ExportForm providers={providers} defaultProviderId={providerId} today={today} /> : null}

      <section aria-label="Slots">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">
            Week of {fmtDate(from)} – {fmtDate(clinicRange(addDaysStr(weekStart, 6), addDaysStr(weekStart, 6)).from)}
          </h2>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm"><Link href={weekHref(addDaysStr(weekStart, -7))}><ChevronLeft /> Previous</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href={weekHref(today)}>This week</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href={weekHref(addDaysStr(weekStart, 7))}>Next <ChevronRight /></Link></Button>
          </div>
        </div>

        {slots.length === 0 ? (
          <EmptyState title="No slots this week" description="Create a single slot or generate a recurring pattern above." />
        ) : (
          <div className="space-y-4">
            {[...days.entries()].map(([day, list]) => (
              <Card key={day}>
                <CardContent className="pt-4">
                  <h3 className="mb-2 text-sm font-semibold">{fmtDate(list[0].start_time)}</h3>
                  <ul className="divide-y">
                    {list.map((s) => {
                      const appt = appts.get(s.id);
                      const archived = s.archived_at !== null;
                      const mins = Math.round((Date.parse(s.end_time) - Date.parse(s.start_time)) / 60000);
                      return (
                        <li key={s.id} className="flex flex-wrap items-center gap-3 py-2.5">
                          <span className={`w-28 font-medium tabular-nums ${archived ? "text-muted-foreground line-through" : ""}`}>
                            {fmtRange(s.start_time, s.end_time)}
                          </span>
                          {archived ? <Badge>Archived</Badge> : s.status === "booked" ? <Badge tone="blue">Booked</Badge> : <Badge tone="green">Available</Badge>}
                          {appt ? (
                            <span className="flex items-center gap-2 text-sm">
                              <Link href={`${apptBase}/${appt.id}`} className="font-medium text-primary hover:underline">{appt.patient_name}</Link>
                              <Badge tone={STATUS_TONE[appt.status]}>{STATUS_LABEL[appt.status]}</Badge>
                            </span>
                          ) : null}
                          <div className="ml-auto">
                            <SlotActions
                              slotId={s.id}
                              archived={archived}
                              booked={s.status === "booked"}
                              defaults={{ date: fmtDayKey(s.start_time), time: fmtTime(s.start_time), durationMinutes: mins }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
