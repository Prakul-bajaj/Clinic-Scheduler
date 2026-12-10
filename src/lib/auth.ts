import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ActionError } from "@/lib/errors";
import type { UserRole } from "@/types/database";

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  /** providers.id for provider users, otherwise null. */
  providerId: string | null;
};

export const HOME: Record<UserRole, string> = {
  front_desk: "/frontdesk/dashboard",
  provider: "/provider/dashboard",
};

/**
 * The verified current user, or null. Uses auth.getUser() (validated against the Auth
 * server, not just the cookie) and reads the ROLE FROM public.profiles - never from
 * user_metadata, which the user can edit. Inactive accounts resolve to null.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!profile || !profile.is_active) return null;

  let providerId: string | null = null;
  if (profile.role === "provider") {
    const { data: provider } = await supabase.from("providers").select("id").eq("profile_id", profile.id).maybeSingle();
    providerId = provider?.id ?? null;
  }
  return { id: profile.id, email: data.user.email ?? "", fullName: profile.full_name, role: profile.role, providerId };
});

/** For pages/layouts: redirect when not signed in or when the role does not match. */
export async function requireRole(role: UserRole): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== role) redirect(HOME[user.role]);
  return user;
}

/** For Server Actions / Route Handlers: throw instead of redirecting (these are public endpoints). */
export async function requireActionUser(roles: UserRole | UserRole[]): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new ActionError("Your session has expired. Please sign in again.", 401);
  const allowed = Array.isArray(roles) ? roles : [roles];
  if (!allowed.includes(user.role)) throw new ActionError("You do not have permission to do that", 403);
  return user;
}
