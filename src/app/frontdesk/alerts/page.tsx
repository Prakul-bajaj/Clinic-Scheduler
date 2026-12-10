import { AlertsList } from "@/components/alerts-list";
import { PageHeader } from "@/components/ui/empty-state";
import { unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Unconfirmed alerts" };

export default async function AlertsPage() {
  const supabase = await createClient();
  const alerts = unwrap(await supabase.rpc("list_unconfirmed_alerts"));
  return (
    <>
      <PageHeader
        title="Unconfirmed Alerts"
        description="Requested appointments starting within 24 hours. Contact the patient, then dismiss. A dismissed alert returns if the appointment is still unconfirmed one hour before it starts."
      />
      <AlertsList initial={alerts} />
    </>
  );
}
