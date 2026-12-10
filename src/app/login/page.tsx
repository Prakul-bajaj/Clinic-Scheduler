import { CalendarCheck2, HeartPulse, ShieldCheck, Users } from "lucide-react";
import { redirect } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { getSessionUser, HOME } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

const POINTS = [
  { icon: CalendarCheck2, text: "Real-time availability across every provider" },
  { icon: Users, text: "Front desk and clinician workflows in one place" },
  { icon: ShieldCheck, text: "Role-based access that keeps patient data safe" },
];

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect(HOME[user.role]);
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-[#0b1220] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-[var(--brand-from)]/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 size-[28rem] rounded-full bg-[var(--brand-to)]/40 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br text-[var(--on-brand)] from-[var(--brand-from)] to-[var(--brand-to)] shadow-lg ring-1 ring-white/20">
            <HeartPulse className="size-6" />
          </span>
          <span className="text-lg font-semibold tracking-tight">Clinic Scheduler</span>
        </div>
        <div className="relative max-w-md animate-fade-up">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">
            Scheduling that keeps your clinic running smoothly.
          </h2>
          <p className="mt-4 text-base text-slate-300">
            Book, confirm and manage appointments with clarity, from the front desk to the consulting room.
          </p>
          <ul className="mt-8 space-y-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-slate-200">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <Icon className="size-4 text-teal-300" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-400">© {new Date().getFullYear()} Clinic Scheduler</p>
      </section>

      <section className="relative flex items-center justify-center p-6">
        <ThemeToggle className="absolute right-5 top-5 bg-card" />
        <div className="w-full max-w-sm animate-fade-up">
          <div className="mb-8 lg:text-left">
            <span className="mb-5 flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--brand-from)] to-[var(--brand-to)] text-[var(--on-brand)] shadow-lg shadow-primary/30 lg:hidden">
              <HeartPulse className="size-6" />
            </span>
            <h1 className="text-3xl font-semibold tracking-tight">Welcome back</h1>
            <p className="mt-2 text-sm text-muted-foreground">Sign in with your staff account to continue.</p>
          </div>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
