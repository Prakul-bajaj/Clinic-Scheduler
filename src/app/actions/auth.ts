"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { HOME } from "@/lib/auth";
import { loginSchema } from "@/lib/validation";
import { clearFailures, isLimited, recordFailure } from "@/lib/rate-limit";
import type { ActionResult } from "@/lib/actions";

const GENERIC = "Invalid email or password";

export async function loginAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: GENERIC };
  const { email, password } = parsed.data;

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const keys = [`ip:${ip}`, `email:${email.toLowerCase()}`];
  if (keys.some((k) => isLimited(k))) {
    return { ok: false, error: "Too many failed attempts. Please wait a few minutes and try again." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    keys.forEach((k) => recordFailure(k));
    return { ok: false, error: GENERIC };
  }

  // The role comes from public.profiles. Deactivated or profile-less users are signed
  // straight back out and get the same generic message (no account enumeration).
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    keys.forEach((k) => recordFailure(k));
    return { ok: false, error: GENERIC };
  }

  keys.forEach((k) => clearFailures(k));
  return { ok: true, data: { redirectTo: HOME[profile.role] } };
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
}
