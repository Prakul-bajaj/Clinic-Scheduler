"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, Pencil, RotateCcw } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { archiveSlotAction, restoreSlotAction, updateSlotAction } from "@/app/actions/slots";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useAction } from "@/hooks/use-action";
import { updateSlotSchema } from "@/lib/validation";

type Values = z.infer<typeof updateSlotSchema>;

export type SlotActionProps = {
  slotId: string;
  archived: boolean;
  booked: boolean;
  defaults: { date: string; time: string; durationMinutes: number };
};

export function SlotActions({ slotId, archived, booked, defaults }: SlotActionProps) {
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(updateSlotSchema),
    defaultValues: { slotId, ...defaults },
  });

  if (booked) return <span className="text-xs text-muted-foreground">Locked while booked</span>;

  if (archived) {
    return (
      <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => restoreSlotAction({ slotId }), { success: "Slot restored" })}>
        <RotateCcw /> Restore
      </Button>
    );
  }

  return (
    <div className="flex gap-2">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm"><Pencil /> Edit</Button>
        </DialogTrigger>
        <DialogContent title="Edit slot" description="Only unbooked slots can be edited. Times are in clinic time.">
          <form
            noValidate
            className="space-y-3"
            onSubmit={handleSubmit(async (v) => {
              const res = await run(() => updateSlotAction(v), { success: "Slot updated" });
              if (res.ok) setOpen(false);
            })}
          >
            <input type="hidden" {...register("slotId")} />
            <Field label="Date" htmlFor={`e-date-${slotId}`} error={errors.date?.message}>
              <Input id={`e-date-${slotId}`} type="date" {...register("date")} />
            </Field>
            <Field label="Start time" htmlFor={`e-time-${slotId}`} error={errors.time?.message}>
              <Input id={`e-time-${slotId}`} type="time" {...register("time")} />
            </Field>
            <Field label="Duration (min)" htmlFor={`e-dur-${slotId}`} error={errors.durationMinutes?.message}>
              <Input id={`e-dur-${slotId}`} type="number" min={5} max={480} step={5} {...register("durationMinutes", { valueAsNumber: true })} />
            </Field>
            <Button type="submit" disabled={pending}>Save changes</Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        trigger={<Button variant="outline" size="sm"><Archive /> Archive</Button>}
        title="Archive this slot?"
        description="It will disappear from booking search. You can restore it later if it does not conflict with another active slot."
        confirmLabel="Archive slot"
        destructive
        onConfirm={async () => { await run(() => archiveSlotAction({ slotId }), { success: "Slot archived" }); }}
      />
    </div>
  );
}
