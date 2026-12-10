"use client";

import { useQueryClient } from "@tanstack/react-query";
import { BellRing, Phone } from "lucide-react";
import Link from "next/link";
import { dismissAlertAction } from "@/app/actions/appointments";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ALERTS_KEY, useAlerts } from "@/hooks/use-alerts";
import { useAction } from "@/hooks/use-action";
import { fmtDate, fmtRange } from "@/lib/time";
import type { AlertRow } from "@/types/database";

function relative(startIso: string) {
  const mins = Math.round((Date.parse(startIso) - Date.now()) / 60000);
  if (mins < 60) return `in ${Math.max(mins, 0)} min`;
  const h = Math.floor(mins / 60);
  return `in ${h} h ${mins % 60} min`;
}

export function AlertsList({ initial }: { initial: AlertRow[] }) {
  const { data = initial, isFetching, dataUpdatedAt } = useAlerts(initial);
  const client = useQueryClient();
  const { run, pending } = useAction();

  async function dismiss(id: string) {
    const res = await run(() => dismissAlertAction({ appointmentId: id }), { success: "Alert dismissed", refresh: false });
    if (res.ok) await client.invalidateQueries({ queryKey: ALERTS_KEY });
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {data.length} unconfirmed · refreshes every 60 seconds{isFetching ? " · updating…" : dataUpdatedAt ? "" : ""}
      </p>
      {data.length === 0 ? (
        <EmptyState title="All clear" description="No requested appointments are starting within 24 hours without confirmation." />
      ) : (
        data.map((a) => (
          <Card key={a.appointment_id} className="animate-fade-up border-l-4 border-l-warning">
            <CardContent className="flex flex-wrap items-center gap-4 pt-5">
              <span className="flex size-10 items-center justify-center rounded-full bg-warning/15"><BellRing className="size-5 text-warning" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  <Link href={`/frontdesk/appointments/${a.appointment_id}`} className="text-primary hover:underline">{a.patient_name}</Link>
                  <Badge tone="amber">Requested</Badge>
                  {a.reappeared ? <Badge tone="red">Reappeared: under 1 hour</Badge> : null}
                </p>
                <p className="text-sm text-muted-foreground" suppressHydrationWarning>
                  {fmtDate(a.start_time)} · {fmtRange(a.start_time, a.end_time)} ({relative(a.start_time)}) · {a.provider_name}
                </p>
                {a.patient_phone ? (
                  <p className="mt-1 flex items-center gap-1 text-sm"><Phone className="size-3.5" /> <a href={`tel:${a.patient_phone}`} className="hover:underline">{a.patient_phone}</a></p>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Button asChild variant="outline" size="sm"><Link href={`/frontdesk/appointments/${a.appointment_id}`}>Open &amp; confirm</Link></Button>
                <Button size="sm" variant="secondary" disabled={pending} onClick={() => dismiss(a.appointment_id)}>Dismiss</Button>
              </div>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
