import { ZodError, type ZodType } from "zod";
import { requireActionUser, type SessionUser } from "@/lib/auth";
import { createClient, type SupabaseServer } from "@/lib/supabase/server";
import { ActionError, friendlyDbError } from "@/lib/errors";
import type { UserRole } from "@/types/database";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

export type Ctx = { supabase: SupabaseServer; user: SessionUser };

/**
 * Wraps every Server Action: re-authenticates, re-checks the role on the server,
 * validates the input with Zod and converts every failure into a friendly result.
 * Server Actions are public HTTP endpoints, so nothing here trusts the UI.
 */
export async function runAction<S extends ZodType, T>(
  roles: UserRole | UserRole[],
  schema: S,
  input: unknown,
  fn: (data: import("zod").infer<S>, ctx: Ctx) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const user = await requireActionUser(roles);
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new ActionError(firstIssue(parsed.error));
    const supabase = await createClient();
    return { ok: true, data: await fn(parsed.data, { supabase, user }) };
  } catch (e) {
    if (e instanceof ActionError) return { ok: false, error: e.message };
    console.error("[action]", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export function firstIssue(error: ZodError): string {
  const issue = error.issues[0];
  return issue?.message ?? "Invalid input";
}

type DbResponse<D> = { data: D; error: { message: string; code?: string } | null };

/** Unwrap a Supabase response, throwing a friendly ActionError on failure. */
export function unwrap<D>(res: DbResponse<D>): NonNullable<D> {
  if (res.error) throw friendlyDbError(res.error);
  return res.data as NonNullable<D>;
}

/** Like unwrap, for `.maybeSingle()` queries where "no row" (null) is a valid answer. */
export function unwrapMaybe<D>(res: DbResponse<D>): NonNullable<D> | null {
  if (res.error) throw friendlyDbError(res.error);
  return (res.data as NonNullable<D> | null) ?? null;
}
