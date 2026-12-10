import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/empty-state";
import { ReassignDialog } from "@/components/appointment/reassign-dialog";
import { StatusActions } from "@/components/appointment/status-actions";
import { SupportingProviders } from "@/components/appointment/supporting-providers";
import { Timeline } from "@/components/appointment/timeline";
import { VisitNotes } from "@/components/appointment/visit-notes";
import { unwrap, unwrapMaybe } from "@/lib/actions";
import type { SessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/status";
import { fmtDate, fmtDateTime, fmtRange } from "@/lib/time";
import { uuid } from "@/lib/validation";

/**
 * One detail page for both roles. Every query runs as the signed-in user, so Row Level
 * Security returns nothing for a provider who is not on the appointment -> 404.
 */
export async function AppointmentDetail({ id, user }: { id: string; user: SessionUser }) {
  if (!uuid.safeParse(id).success) notFound();
  const supabase = await createClient();

  const appt = unwrapMaybe(await supabase.from("appointments").select("*").eq("id", id).maybeSingle());
  if (!appt) notFound();

  const [providersRes, supportingRes, notesRes, eventsRes, profilesRes] = await Promise.all([
    supabase.from("providers").select("id, profile_id, display_name, specialty").order("display_name"),
    supabase.from("appointment_supporting_providers").select("provider_id, added_at").eq("appointment_id", id).order("added_at"),
    supabase.from("visit_notes").select("*").eq("appointment_id", id).order("created_at"),
    supabase.from("appointment_events").select("*").eq("appointment_id", id).order("id"),
    user.role === "front_desk" ? supabase.from("profiles").select("id, full_name") : Promise.resolve({ data: [], error: null }),
  ]);
  const providers = unwrap(providersRes);
  const providerById = new Map(providers.map((p) => [p.id, p]));
  const supportingIds = new Set(unwrap(supportingRes).map((s) => s.provider_id));
  const supporting = [...supportingIds].flatMap((pid) => {
    const p = providerById.get(pid);
    return p ? [{ id: p.id, name: p.display_name, specialty: p.specialty }] : [];
  });

  const actorNames: Record<string, string> = {};
  for (const p of providers) actorNames[p.profile_id] = p.display_name;
  for (const p of unwrap(profilesRes) ?? []) actorNames[p.id] = p.full_name;

  const notes = unwrap(notesRes).map((n) => ({
    id: n.id, content: n.content, createdAt: n.created_at, updatedAt: n.updated_at,
    authorName: providerById.get(n.author_provider_id)?.display_name ?? "Provider",
    mine: n.author_provider_id === user.providerId,
  }));

  const scheduling = providerById.get(appt.scheduling_provider_id);
  const isMain = user.role === "provider" && appt.scheduling_provider_id === user.providerId;
  const back = user.role === "front_desk" ? "/frontdesk/appointments" : "/provider/schedule";
  const candidates = providers
    .filter((p) => p.id !== appt.scheduling_provider_id && !supportingIds.has(p.id))
    .map((p) => ({ id: p.id, name: `${p.display_name} (${p.specialty})` }));

  return (
    <>
      <PageHeader title={appt.patient_name} description={`${fmtDate(appt.start_time)} · ${fmtRange(appt.start_time, appt.end_time)}`}>
        <Badge tone={STATUS_TONE[appt.status]} className="px-3 py-1 text-sm">{STATUS_LABEL[appt.status]}</Badge>
        <Link href={back} className="inline-flex items-center gap-1 rounded-lg border bg-card px-3 py-1.5 text-sm font-medium shadow-xs transition-colors hover:border-primary/40 hover:text-primary">
          <ArrowLeft className="size-4" /> Back to list
        </Link>
      </PageHeader>

      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Actions</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <StatusActions appointmentId={appt.id} status={appt.status} startTime={appt.start_time} role={user.role} isMainProvider={isMain} />
              {user.role === "front_desk" ? (
                <ReassignDialog
                  appointmentId={appt.id} currentProviderId={appt.scheduling_provider_id} startTime={appt.start_time}
                  providers={providers.map((p) => ({ id: p.id, name: `${p.display_name} (${p.specialty})` }))}
                  disabled={!["requested", "confirmed"].includes(appt.status)}
                />
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Patient &amp; scheduling</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <Item label="Patient">{appt.patient_name}</Item>
                <Item label="Phone">{appt.patient_phone ?? "—"}</Item>
                <Item label="Scheduling provider">{scheduling ? `${scheduling.display_name} (${scheduling.specialty})` : "—"}</Item>
                <Item label="Booked">{fmtDateTime(appt.created_at)}</Item>
                <Item label="Patient notes" wide>{appt.patient_notes ?? "—"}</Item>
                {appt.status === "cancelled" ? <Item label="Cancellation reason" wide>{appt.cancellation_reason}</Item> : null}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Supporting providers</CardTitle></CardHeader>
            <CardContent>
              <SupportingProviders appointmentId={appt.id} supporting={supporting} candidates={candidates}
                editable={user.role === "front_desk" && appt.status !== "cancelled"} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Visit notes</CardTitle></CardHeader>
            <CardContent>
              <VisitNotes appointmentId={appt.id} notes={notes} canWrite={user.role === "provider" && appt.status !== "cancelled"} />
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader><CardTitle>Activity timeline</CardTitle></CardHeader>
          <CardContent><Timeline events={unwrap(eventsRes)} actorNames={actorNames} /></CardContent>
        </Card>
      </div>
    </>
  );
}

function Item({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`rounded-xl bg-muted/50 px-4 py-3 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap font-medium">{children}</dd>
    </div>
  );
}
