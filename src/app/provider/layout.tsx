import { Sidebar } from "@/components/sidebar";
import { requireRole } from "@/lib/auth";

export default async function ProviderLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("provider");
  return <Sidebar role="provider" fullName={user.fullName}>{children}</Sidebar>;
}
