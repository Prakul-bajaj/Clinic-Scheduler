import { CalendarCheck, CalendarClock, UserCheck, UserX } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatTile } from "@/components/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/empty-state";
import { unwrap } from "@/lib/actions";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/status";
import { CLINIC_TZ, clinicRange, fmtDate, fmtRange, todayInClinic } from "@/lib/time";
import type { DashboardStats } from "@/types/database";

export const metadata = { title: "Dashboard" };

export default async function ProviderDashboard() {
  const user = await requireRole("provider");
  if (!user.providerId) notFound();
  const supabase = await createClient();
  const today = todayInClinic();
  const { from, to } = clinicRange(today, today);

  // RLS scopes both calls to this provider's own appointments (scheduling or supporting).
  const [statsRes, listRes] = await Promise.all([
    supabase.rpc("get_dashboard_stats", { p_timezone: CLINIC_TZ }),
    supabase.rpc("search_appointments", { p_from: from, p_to: to, p_sort: "start_time", p_dir: "asc", p_limit: 100 }),
  ]);
  const s = unwrap(statsRes) as unknown as DashboardStats;
  const todays = unwrap(listRes).filter((a) => a.status !== "cancelled");

  return (
    <>
      <PageHeader title={`Welcome, ${user.fullName}`} description={`${fmtDate(from)} · ${CLINIC_TZ}`} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="My appointments today" value={s.today_total} icon={CalendarCheck} accent="brand" />
        <StatTile label="Checked in now" value={s.checked_in_now} icon={UserCheck} accent="teal" />
        <StatTile label="No-shows this week" value={s.no_shows_this_week} icon={UserX} accent="red" />
        <StatTile label="Upcoming confirmed" value={s.upcoming_confirmed} icon={CalendarClock} accent="blue" />
      </div>
      <Card>
        <CardHeader><CardTitle>Today&apos;s schedule</CardTitle></CardHeader>
        <CardContent>
          {todays.length === 0 ? (
            <EmptyState title="Nothing scheduled today" description="Enjoy the quiet, or add availability under My Availability." />
          ) : (
            <ul className="divide-y">
              {todays.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-3 transition-colors hover:bg-muted/40">
                  <span className="w-28 font-medium tabular-nums">{fmtRange(a.start_time, a.end_time)}</span>
                  <Link href={`/provider/appointments/${a.id}`} className="font-medium text-primary hover:underline">{a.patient_name}</Link>
                  <Badge tone={STATUS_TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>
                  {a.is_supporting ? <Badge tone="violet">Supporting · {a.provider_name}</Badge> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
