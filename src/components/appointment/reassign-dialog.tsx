"use client";

import { ArrowRightLeft } from "lucide-react";
import { useState } from "react";
import { findSlotsAction, reassignAppointmentAction } from "@/app/actions/appointments";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useAction } from "@/hooks/use-action";
import { fmtDate, fmtDayKey, fmtRange } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { AvailableSlotRow } from "@/types/database";

export function ReassignDialog({
  appointmentId, currentProviderId, startTime, providers, disabled,
}: {
  appointmentId: string; currentProviderId: string; startTime: string; disabled: boolean;
  providers: { id: string; name: string }[];
}) {
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [providerId, setProviderId] = useState("");
  const [slots, setSlots] = useState<AvailableSlotRow[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  async function pick(id: string) {
    setProviderId(id);
    setSelected(null);
    setSlots(null);
    if (!id) return;
    // Slots on the appointment's day first (same-time match is highlighted), then the following week.
    const res = await run(() => findSlotsAction({ providerId: id, date: fmtDayKey(startTime), days: 14 }), { refresh: false });
    if (res.ok) {
      const sameTime = (s: AvailableSlotRow) => (s.start_time === startTime ? 0 : 1);
      setSlots([...res.data].sort((a, b) => sameTime(a) - sameTime(b) || a.start_time.localeCompare(b.start_time)));
      const match = res.data.find((s) => s.start_time === startTime);
      if (match) setSelected(match.id);
    }
  }

  async function submit() {
    if (!selected) return;
    const res = await run(() => reassignAppointmentAction({ appointmentId, providerId, slotId: selected }), { success: "Appointment reassigned" });
    if (res.ok) setOpen(false);
    else await pick(providerId);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={disabled}><ArrowRightLeft /> Reassign</Button>
      </DialogTrigger>
      <DialogContent title="Reassign to another provider" description="Pick the new provider, then one of their free slots. The old slot is released.">
        <div className="space-y-4">
          <Field label="New provider" htmlFor="ra-prov">
            <Select id="ra-prov" value={providerId} onChange={(e) => void pick(e.target.value)}>
              <option value="">Select a provider…</option>
              {providers.filter((p) => p.id !== currentProviderId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          {slots ? (
            slots.length === 0 ? (
              <p className="rounded-md border border-dashed p-3 text-center text-sm text-muted-foreground">This provider has no free slots in the next two weeks.</p>
            ) : (
              <ul className="max-h-60 space-y-1 overflow-y-auto rounded-md border p-1" role="listbox" aria-label="Free slots">
                {slots.map((s) => (
                  <li key={s.id}>
                    <button type="button" role="option" aria-selected={selected === s.id} onClick={() => setSelected(s.id)}
                      className={cn("flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm hover:bg-muted", selected === s.id && "bg-secondary ring-1 ring-primary")}>
                      <span>{fmtDate(s.start_time)} · {fmtRange(s.start_time, s.end_time)}</span>
                      {s.start_time === startTime ? <span className="text-xs font-medium text-success">Same time</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
          <div className="flex justify-end">
            <Button disabled={!selected || pending} onClick={submit}>Reassign appointment</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
