"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { addSupportingProviderAction, removeSupportingProviderAction } from "@/app/actions/appointments";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";

export function SupportingProviders({
  appointmentId, supporting, candidates, editable,
}: {
  appointmentId: string;
  supporting: { id: string; name: string; specialty: string }[];
  candidates: { id: string; name: string }[];
  editable: boolean;
}) {
  const { run, pending } = useAction();
  const [pick, setPick] = useState("");

  return (
    <div className="space-y-3">
      {supporting.length === 0 ? (
        <p className="text-sm text-muted-foreground">No supporting providers.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {supporting.map((p) => (
            <li key={p.id} className="flex items-center gap-1 rounded-full border bg-secondary py-1 pl-3 pr-1 text-sm">
              <span>{p.name}</span><Badge className="bg-transparent">{p.specialty}</Badge>
              {editable ? (
                <ConfirmDialog
                  trigger={<button type="button" aria-label={`Remove ${p.name}`} className="rounded-full p-1 hover:bg-muted"><X className="size-3.5" /></button>}
                  title={`Remove ${p.name}?`}
                  description="They will lose access to this appointment. The removal is recorded in the timeline."
                  confirmLabel="Remove" destructive
                  onConfirm={async () => { await run(() => removeSupportingProviderAction({ appointmentId, providerId: p.id }), { success: "Supporting provider removed" }); }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {editable && candidates.length > 0 ? (
        <div className="flex gap-2">
          <Select aria-label="Add supporting provider" className="max-w-64" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Add a supporting provider…</option>
            {candidates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Button variant="secondary" disabled={!pick || pending}
            onClick={async () => { const r = await run(() => addSupportingProviderAction({ appointmentId, providerId: pick }), { success: "Supporting provider added" }); if (r.ok) setPick(""); }}>
            <Plus /> Add
          </Button>
        </div>
      ) : null}
    </div>
  );
}
