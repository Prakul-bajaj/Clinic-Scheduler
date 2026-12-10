"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDaysStr } from "@/lib/time";
import { cn } from "@/lib/utils";

const VIEWS = [
  { id: "day", label: "Daily" },
  { id: "week", label: "Weekly" },
  { id: "range", label: "Date range" },
] as const;

export function ScheduleViewTabs({
  view, date, from, to,
}: { view: "day" | "week" | "range"; date: string; from: string; to: string }) {
  const router = useRouter();
  const href = (p: Record<string, string>) => `/provider/schedule?${new URLSearchParams(p).toString()}`;
  const step = view === "week" ? 7 : 1;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <div className="inline-flex rounded-lg border bg-card p-1" role="tablist" aria-label="Schedule view">
        {VIEWS.map((v) => (
          <Link
            key={v.id} role="tab" aria-selected={view === v.id}
            href={href(v.id === "range" ? { view: v.id, from, to } : { view: v.id, date })}
            className={cn("rounded-md px-3 py-1.5 text-sm font-medium", view === v.id ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
          >
            {v.label}
          </Link>
        ))}
      </div>

      {view === "range" ? (
        <div className="flex items-center gap-2">
          <Input aria-label="From date" type="date" className="w-40" value={from} onChange={(e) => e.target.value && router.push(href({ view, from: e.target.value, to: to < e.target.value ? e.target.value : to }))} />
          <span className="text-muted-foreground">to</span>
          <Input aria-label="To date" type="date" className="w-40" value={to} min={from} onChange={(e) => e.target.value && router.push(href({ view, from, to: e.target.value }))} />
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="icon" aria-label="Previous"><Link href={href({ view, date: addDaysStr(date, -step) })}><ChevronLeft /></Link></Button>
          <Input aria-label="Date" type="date" className="w-40" value={date} onChange={(e) => e.target.value && router.push(href({ view, date: e.target.value }))} />
          <Button asChild variant="outline" size="icon" aria-label="Next"><Link href={href({ view, date: addDaysStr(date, step) })}><ChevronRight /></Link></Button>
          {view === "week" ? <span className="text-sm text-muted-foreground">{from} – {to}</span> : null}
        </div>
      )}
    </div>
  );
}
