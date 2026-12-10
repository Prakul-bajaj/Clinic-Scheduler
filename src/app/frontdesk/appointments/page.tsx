import { redirect } from "next/navigation";
import { AppointmentFilters } from "@/components/appointment-filters";
import { AppointmentsTable } from "@/components/appointments-table";
import { BookAppointmentDialog } from "@/components/appointment/book-dialog";
import { PageHeader } from "@/components/ui/empty-state";
import { unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";
import { addDaysStr, clinicToUtc } from "@/lib/time";
import { appointmentsQuerySchema, PAGE_SIZE } from "@/lib/validation";

export const metadata = { title: "Appointments" };

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const flat = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const q = appointmentsQuerySchema.parse(flat);

  const supabase = await createClient();
  const [providersRes, listRes] = await Promise.all([
    supabase.from("providers").select("id, display_name").order("display_name"),
    supabase.rpc("search_appointments", {
      p_search: q.q || null,
      p_provider_id: q.provider ?? null,
      p_status: q.status ?? null,
      p_from: q.from ? clinicToUtc(q.from) : null,
      p_to: q.to ? clinicToUtc(addDaysStr(q.to, 1)) : null,
      p_sort: q.sort,
      p_dir: q.dir,
      p_limit: PAGE_SIZE,
      p_offset: (q.page - 1) * PAGE_SIZE,
    }),
  ]);
  const providers = unwrap(providersRes).map((p) => ({ id: p.id, name: p.display_name }));
  const rows = unwrap(listRes);

  // A page past the end (e.g. after narrowing a filter) -> back to page 1.
  if (rows.length === 0 && q.page > 1) {
    const next = new URLSearchParams(Object.entries(flat).filter(([, v]) => v) as [string, string][]);
    next.delete("page");
    redirect(`/frontdesk/appointments?${next.toString()}`);
  }

  return (
    <>
      <PageHeader title="Appointments" description="Search, filter and manage bookings.">
        <BookAppointmentDialog providers={providers} />
      </PageHeader>
      <AppointmentFilters providers={providers} />
      <AppointmentsTable
        rows={rows}
        total={Number(rows[0]?.total_count ?? 0)}
        page={q.page}
        pageSize={PAGE_SIZE}
        sort={q.sort}
        dir={q.dir}
        detailBase="/frontdesk/appointments"
      />
    </>
  );
}
