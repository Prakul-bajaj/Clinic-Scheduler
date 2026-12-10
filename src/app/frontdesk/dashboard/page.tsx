import { format, parseISO } from "date-fns";
import { CalendarCheck, CalendarClock, UserCheck, UserX } from "lucide-react";
import { DashboardCharts } from "@/components/charts/dashboard-charts";
import { StatTile } from "@/components/stat-tile";
import { PageHeader } from "@/components/ui/empty-state";
import { unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";
import { addDaysStr, CLINIC_TZ, clinicToUtc, todayInClinic } from "@/lib/time";
import type { DashboardStats } from "@/types/database";

export const metadata = { title: "Dashboard" };
const WINDOW_DAYS = 14;

export default async function FrontDeskDashboard() {
  const supabase = await createClient();
  const today = todayInClinic();
  const from = clinicToUtc(addDaysStr(today, -WINDOW_DAYS));
  const to = clinicToUtc(addDaysStr(today, WINDOW_DAYS + 1));

  const [stats, byProvider, byStatus, rate] = await Promise.all([
    supabase.rpc("get_dashboard_stats", { p_timezone: CLINIC_TZ }),
    supabase.rpc("get_appointments_by_provider", { p_from: from, p_to: to }),
    supabase.rpc("get_appointments_by_status", { p_from: from, p_to: to }),
    supabase.rpc("get_weekly_no_show_rate", { p_timezone: CLINIC_TZ, p_weeks: 8 }),
  ]);
  const s = unwrap(stats) as unknown as DashboardStats;

  return (
    <>
      <PageHeader title="Dashboard" description={`Clinic operations at a glance · ${CLINIC_TZ}`} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Scheduled today" value={s.today_total} hint="Excludes cancelled" icon={CalendarCheck} accent="brand" />
        <StatTile label="Checked in now" value={s.checked_in_now} icon={UserCheck} accent="teal" />
        <StatTile label="No-shows this week" value={s.no_shows_this_week} hint="Monday to Sunday" icon={UserX} accent="red" />
        <StatTile label="Upcoming confirmed" value={s.upcoming_confirmed} icon={CalendarClock} accent="blue" />
      </div>
      <DashboardCharts
        rangeLabel={`${WINDOW_DAYS} days either side of today`}
        byProvider={unwrap(byProvider).map((r) => ({ name: r.provider_name, total: Number(r.total) }))}
        byStatus={unwrap(byStatus).map((r) => ({ status: r.status, total: Number(r.total) }))}
        noShowRate={unwrap(rate).map((r) => ({
          week: format(parseISO(r.week_start), "d MMM"), rate: Number(r.rate), noShows: Number(r.no_shows), total: Number(r.total),
        }))}
      />
    </>
  );
}
