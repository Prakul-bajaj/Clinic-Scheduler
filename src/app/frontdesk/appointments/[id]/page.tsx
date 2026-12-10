import { AppointmentDetail } from "@/components/appointment/appointment-detail";
import { requireRole } from "@/lib/auth";

export const metadata = { title: "Appointment" };

export default async function FrontDeskAppointment({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("front_desk");
  const { id } = await params;
  return <AppointmentDetail id={id} user={user} />;
}
