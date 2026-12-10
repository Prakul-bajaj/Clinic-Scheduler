"use client";

import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/input";

export function ProviderSwitcher({ current, providers }: { current: string; providers: { id: string; name: string }[] }) {
  const router = useRouter();
  return (
    <Select
      aria-label="Switch provider"
      className="w-52"
      value={current}
      onChange={(e) => router.push(`/frontdesk/providers/${e.target.value}/availability`)}
    >
      {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </Select>
  );
}
