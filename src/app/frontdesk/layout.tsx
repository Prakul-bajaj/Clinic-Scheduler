import { Sidebar } from "@/components/sidebar";
import { requireRole } from "@/lib/auth";

export default async function FrontDeskLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("front_desk");
  return <Sidebar role="front_desk" fullName={user.fullName}>{children}</Sidebar>;
}
