import Link from "next/link";
import { Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/empty-state";
import { unwrap } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Provider availability" };

export default async function ProvidersPage() {
  const supabase = await createClient();
  const providers = unwrap(await supabase.from("providers").select("id, display_name, specialty").order("display_name"));
  return (
    <>
      <PageHeader title="Provider Management / Availability" description="Select a provider to manage their slots." />
      {providers.length === 0 ? (
        <EmptyState title="No providers registered" description="Providers are created by the admin seed script." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {providers.map((p) => (
            <Card key={p.id} className="animate-fade-up transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30">
              <CardContent className="flex items-center gap-4 pt-5">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)] text-[var(--on-brand)] shadow-md shadow-primary/30"><Stethoscope className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.display_name}</p>
                  <p className="text-sm text-muted-foreground">{p.specialty}</p>
                </div>
                <Button asChild size="sm"><Link href={`/frontdesk/providers/${p.id}/availability`}>Availability</Link></Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
