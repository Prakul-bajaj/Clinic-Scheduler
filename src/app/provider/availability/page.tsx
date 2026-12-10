import { notFound } from "next/navigation";
import { AvailabilityManager } from "@/components/availability/availability-manager";
import { PageHeader } from "@/components/ui/empty-state";
import { requireRole } from "@/lib/auth";

export const metadata = { title: "My availability" };

export default async function ProviderAvailability({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const user = await requireRole("provider");
  if (!user.providerId) notFound();
  const { week } = await searchParams;
  return (
    <>
      <PageHeader title="My availability" description="Create, edit, archive and restore your own slots." />
      <AvailabilityManager providerId={user.providerId} role="provider" basePath="/provider/availability" weekParam={week} />
    </>
  );
}
