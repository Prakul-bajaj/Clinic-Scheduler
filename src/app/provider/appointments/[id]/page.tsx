import { AppointmentDetail } from "@/components/appointment/appointment-detail";
import { requireRole } from "@/lib/auth";

export const metadata = { title: "Appointment" };

export default async function ProviderAppointment({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("provider");
  const { id } = await params;
  return <AppointmentDetail id={id} user={user} />;
}
