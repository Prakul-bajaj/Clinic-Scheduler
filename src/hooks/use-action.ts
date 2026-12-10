"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/actions";

/**
 * Runs a Server Action, toasts the outcome and refreshes the server-rendered page.
 * Returns the result so callers can close dialogs / reset forms on success.
 */
export function useAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  async function run<T>(
    action: () => Promise<ActionResult<T>>,
    opts: { success?: string; refresh?: boolean } = {},
  ): Promise<ActionResult<T>> {
    setBusy(true);
    try {
      const res = await action();
      if (res.ok) {
        if (opts.success) toast.success(opts.success);
        if (opts.refresh !== false) startTransition(() => router.refresh());
      } else {
        toast.error(res.error);
      }
      return res;
    } catch {
      toast.error("Network error. Please try again.");
      return { ok: false, error: "Network error" };
    } finally {
      setBusy(false);
    }
  }

  return { run, pending: pending || busy };
}
