import Link from "next/link";
import { notFound } from "next/navigation";
import { AvailabilityManager } from "@/components/availability/availability-manager";
import { PageHeader } from "@/components/ui/empty-state";
import { unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/validation";
import { ProviderSwitcher } from "./provider-switcher";

export const metadata = { title: "Provider availability" };

export default async function FrontDeskAvailability({
  params, searchParams,
}: { params: Promise<{ providerId: string }>; searchParams: Promise<{ week?: string }> }) {
  const { providerId } = await params;
  const { week } = await searchParams;
  if (!uuid.safeParse(providerId).success) notFound();

  const supabase = await createClient();
  const providers = unwrap(await supabase.from("providers").select("id, display_name, specialty").order("display_name"));
  const provider = providers.find((p) => p.id === providerId);
  if (!provider) notFound();

  return (
    <>
      <PageHeader title={provider.display_name} description={`${provider.specialty} · availability`}>
        <ProviderSwitcher current={providerId} providers={providers.map((p) => ({ id: p.id, name: p.display_name }))} />
        <Link href="/frontdesk/providers" className="text-sm text-primary hover:underline">All providers</Link>
      </PageHeader>
      <AvailabilityManager
        providerId={providerId}
        role="front_desk"
        basePath={`/frontdesk/providers/${providerId}/availability`}
        weekParam={week}
        providers={providers.map((p) => ({ id: p.id, name: p.display_name }))}
      />
    </>
  );
}
