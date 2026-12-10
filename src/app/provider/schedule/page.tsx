import { notFound } from "next/navigation";
import { AppointmentFilters } from "@/components/appointment-filters";
import { AppointmentsTable } from "@/components/appointments-table";
import { ScheduleViewTabs } from "@/components/schedule-tabs";
import { PageHeader } from "@/components/ui/empty-state";
import { unwrap } from "@/lib/actions";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDaysStr, clinicRange, clinicToUtc, todayInClinic, weekStartOf } from "@/lib/time";
import { appointmentsQuerySchema, dateStr, PAGE_SIZE } from "@/lib/validation";

export const metadata = { title: "My schedule" };

type View = "day" | "week" | "range";

/**
 * Daily / weekly / date-range views of the provider's own appointments (scheduling OR
 * supporting). The list is produced by the same server-side search RPC as the front desk
 * uses; Row Level Security restricts it to this provider.
 */
export default async function ProviderSchedule({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireRole("provider");
  if (!user.providerId) notFound();
  const raw = await searchParams;
  // Default to the next 14 days so bookings made for later dates are visible straight away.
  const view: View = raw.view === "week" || raw.view === "day" ? raw.view : "range";
  const today = todayInClinic();
  const date = dateStr.safeParse(raw.date).success ? raw.date! : today;

  let fromDate = date;
  let toDate = date;
  if (view === "week") { fromDate = weekStartOf(date); toDate = addDaysStr(fromDate, 6); }
  if (view === "range") {
    const f = dateStr.safeParse(raw.from).success ? raw.from! : today;
    const t = dateStr.safeParse(raw.to).success ? raw.to! : addDaysStr(f, 13);
    fromDate = f; toDate = t >= f ? t : f;
  }

  const q = appointmentsQuerySchema.parse({ q: raw.q, status: raw.status, sort: raw.sort, dir: raw.dir, page: raw.page });
  const { from, to } = view === "range" ? { from: clinicToUtc(fromDate), to: clinicToUtc(addDaysStr(toDate, 1)) } : clinicRange(fromDate, toDate);

  const supabase = await createClient();
  const rows = unwrap(await supabase.rpc("search_appointments", {
    p_search: q.q || null, p_status: q.status ?? null, p_from: from, p_to: to,
    p_sort: q.sort, p_dir: q.dir, p_limit: PAGE_SIZE, p_offset: (q.page - 1) * PAGE_SIZE,
  }));

  return (
    <>
      <PageHeader title="My schedule" description="Appointments where you are the scheduling or a supporting provider. Showing the next 14 days by default." />
      <ScheduleViewTabs view={view} date={date} from={fromDate} to={toDate} />
      <AppointmentFilters showDates={false} keep={["view", "date", "from", "to"]} />
      <AppointmentsTable
        rows={rows} total={Number(rows[0]?.total_count ?? 0)} page={q.page} pageSize={PAGE_SIZE}
        sort={q.sort} dir={q.dir} detailBase="/provider/appointments" showProvider
      />
    </>
  );
}
