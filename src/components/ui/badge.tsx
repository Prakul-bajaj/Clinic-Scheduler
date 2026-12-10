import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", {
  variants: {
    tone: {
      neutral: "bg-muted text-muted-foreground border-transparent",
      blue: "bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-400/10 dark:text-sky-300 dark:border-sky-400/25",
      green: "bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-400/10 dark:text-emerald-300 dark:border-emerald-400/25",
      amber: "bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-400/10 dark:text-amber-300 dark:border-amber-400/25",
      red: "bg-red-50 text-red-700 border-red-200/80 dark:bg-red-400/10 dark:text-red-300 dark:border-red-400/25",
      teal: "bg-teal-50 text-teal-700 border-teal-200/80 dark:bg-teal-400/10 dark:text-teal-300 dark:border-teal-400/25",
      slate: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-400/10 dark:text-slate-300 dark:border-slate-400/25",
      violet: "bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-400/10 dark:text-violet-300 dark:border-violet-400/25",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
