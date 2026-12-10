"use client";

import { CalendarClock, CalendarDays, HeartPulse, LayoutDashboard, LogOut, Menu, Siren, Stethoscope, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { logoutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { useAlerts } from "@/hooks/use-alerts";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/database";

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: "alerts" };

const NAV: Record<UserRole, Item[]> = {
  front_desk: [
    { href: "/frontdesk/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/frontdesk/providers", label: "Provider Availability", icon: Stethoscope },
    { href: "/frontdesk/appointments", label: "Appointments", icon: CalendarDays },
    { href: "/frontdesk/alerts", label: "Unconfirmed Alerts", icon: Siren, badge: "alerts" },
  ],
  provider: [
    { href: "/provider/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/provider/schedule", label: "My Schedule", icon: CalendarDays },
    { href: "/provider/availability", label: "My Availability", icon: CalendarClock },
  ],
};

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)] text-[var(--on-brand)] shadow-md shadow-primary/30">
        <HeartPulse className="size-5" />
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight text-foreground">Clinic Scheduler</span>
        <span className="block text-[11px] font-medium uppercase tracking-widest text-sidebar-muted">Care, on time</span>
      </span>
    </div>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

function AlertBadge() {
  const { data } = useAlerts();
  const count = data?.length ?? 0;
  if (!count) return null;
  return (
    <span
      aria-label={`${count} unconfirmed alerts`}
      className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-semibold text-white shadow-sm shadow-destructive/40"
    >
      {count}
    </span>
  );
}

export function Sidebar({ role, fullName, children }: { role: UserRole; fullName: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  async function logout() {
    await logoutAction();
    router.replace("/login");
    router.refresh();
  }

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 px-3 py-2" aria-label="Main">
      <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest text-sidebar-muted/80">Menu</p>
      {NAV[role].map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all",
              active
                ? "bg-sidebar-accent font-semibold text-secondary-foreground ring-1 ring-primary/15"
                : "text-sidebar-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {active ? <span className="absolute -left-3 top-2 h-6 w-1 rounded-r-full bg-primary" /> : null}
            <item.icon className={cn("size-[18px] transition-colors", active ? "text-primary" : "text-sidebar-muted group-hover:text-foreground")} />
            {item.label}
            {item.badge === "alerts" ? <AlertBadge /> : null}
          </Link>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="m-3 rounded-xl border bg-muted/50 p-3">
      <div className="mb-3 flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)] text-xs font-semibold text-[var(--on-brand)] ring-2 ring-card">
          {initials(fullName)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{fullName}</p>
          <p className="text-xs text-sidebar-muted">{role === "front_desk" ? "Front desk" : "Provider"}</p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" className="flex-1 border bg-card text-sidebar-foreground hover:bg-muted hover:text-foreground" onClick={logout}>
          <LogOut /> Sign out
        </Button>
        <ThemeToggle className="size-8 bg-card text-sidebar-foreground hover:bg-muted hover:text-foreground" />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen md:flex">
      <header className="flex items-center justify-between border-b bg-sidebar px-4 py-3 text-foreground md:hidden">
        <Logo />
        <Button variant="ghost" size="icon" className="text-foreground hover:bg-muted" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((o) => !o)}>
          {open ? <X /> : <Menu />}
        </Button>
      </header>
      <aside
        className={cn(
          "w-full flex-col border-r bg-sidebar md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0",
          open ? "flex" : "hidden",
        )}
      >
        <div className="hidden px-5 pb-4 pt-6 md:block"><Logo /></div>
        {nav}
        {footer}
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-10"><div className="mx-auto max-w-7xl">{children}</div></main>
    </div>
  );
}
