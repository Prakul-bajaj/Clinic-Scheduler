import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const ACCENT = {
  brand: "from-primary/15 to-primary/5 text-primary ring-primary/25",
  teal: "from-teal-500/15 to-teal-500/5 text-teal-600 ring-teal-500/25 dark:text-teal-300",
  blue: "from-sky-500/15 to-sky-500/5 text-sky-700 ring-sky-500/20 dark:text-sky-300",
  red: "from-red-500/15 to-red-500/5 text-red-700 ring-red-500/20 dark:text-red-300",
  violet: "from-violet-500/15 to-violet-500/5 text-violet-700 ring-violet-500/20 dark:text-violet-300",
  amber: "from-amber-500/15 to-amber-500/5 text-amber-700 ring-amber-500/20 dark:text-amber-300",
} as const;

export function StatTile({
  label, value, hint, icon: Icon, accent = "brand",
}: { label: string; value: number | string; hint?: string; icon?: LucideIcon; accent?: keyof typeof ACCENT }) {
  return (
    <Card className="animate-fade-up transition-all duration-200 hover:-translate-y-0.5 hover:shadow-pop/30">
      <CardContent className="flex items-start justify-between gap-3 pt-5">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-2 text-4xl font-semibold tabular-nums tracking-tight" data-testid={`stat-${label}`}>{value}</p>
          {hint ? <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        {Icon ? (
          <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ring-1", ACCENT[accent])}>
            <Icon className="size-5" />
          </span>
        ) : null}
      </CardContent>
    </Card>
  );
}
