"use client";

import { Search } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { ALL_STATUSES, STATUS_LABEL } from "@/lib/status";

export function AppointmentFilters({
  providers, showDates = true, keep = [],
}: { providers?: { id: string; name: string }[]; showDates?: boolean; keep?: string[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [v, setV] = useState({
    q: params.get("q") ?? "", provider: params.get("provider") ?? "", status: params.get("status") ?? "",
    from: params.get("from") ?? "", to: params.get("to") ?? "",
  });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV((s) => ({ ...s, [k]: e.target.value }));

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams();
    for (const [k, val] of Object.entries(v)) {
      if (val && (showDates || (k !== "from" && k !== "to"))) next.set(k, val);
    }
    for (const k of ["sort", "dir", ...keep]) {
      const val = params.get(k);
      if (val) next.set(k, val);
    }
    router.push(`?${next.toString()}`);
  }

  function clear() {
    setV({ q: "", provider: "", status: "", from: "", to: "" });
    const next = new URLSearchParams();
    for (const k of keep) {
      const val = params.get(k);
      if (val) next.set(k, val);
    }
    router.push(`?${next.toString()}`);
  }

  return (
    <form onSubmit={apply} className="mb-4 grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-6" role="search">
      <Field label="Patient name" htmlFor="f-q" className="lg:col-span-2">
        <Input id="f-q" type="search" placeholder="Search by patient name" maxLength={100} value={v.q} onChange={set("q")} />
      </Field>
      {providers ? (
        <Field label="Provider" htmlFor="f-prov">
          <Select id="f-prov" value={v.provider} onChange={set("provider")}>
            <option value="">All providers</option>
            {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      ) : null}
      <Field label="Status" htmlFor="f-status">
        <Select id="f-status" value={v.status} onChange={set("status")}>
          <option value="">All statuses</option>
          {ALL_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </Select>
      </Field>
      {showDates ? (
        <>
          <Field label="From" htmlFor="f-from"><Input id="f-from" type="date" value={v.from} onChange={set("from")} /></Field>
          <Field label="To" htmlFor="f-to"><Input id="f-to" type="date" value={v.to} onChange={set("to")} /></Field>
        </>
      ) : null}
      <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-6 lg:justify-end">
        <Button type="button" variant="ghost" onClick={clear}>Clear</Button>
        <Button type="submit"><Search /> Apply filters</Button>
      </div>
    </form>
  );
}
