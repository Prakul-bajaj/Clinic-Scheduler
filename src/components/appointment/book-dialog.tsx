"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarPlus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { bookSlotAction, findSlotsAction } from "@/app/actions/appointments";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useAction } from "@/hooks/use-action";
import { fmtDate, fmtRange, todayInClinic } from "@/lib/time";
import { cn } from "@/lib/utils";
import { bookSlotSchema } from "@/lib/validation";
import type { AvailableSlotRow } from "@/types/database";

const patientSchema = bookSlotSchema.omit({ slotId: true });
type PatientValues = z.infer<typeof patientSchema>;

export function BookAppointmentDialog({ providers }: { providers: { id: string; name: string }[] }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [providerId, setProviderId] = useState("");
  const [date, setDate] = useState(todayInClinic());
  const [slots, setSlots] = useState<AvailableSlotRow[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const { register, handleSubmit, reset, formState: { errors } } = useForm<PatientValues>({
    resolver: zodResolver(patientSchema), defaultValues: { patientName: "", patientPhone: "", patientNotes: "" },
  });

  async function search() {
    setSelected(null);
    const res = await run(() => findSlotsAction({ providerId: providerId || undefined, date: date || undefined, days: 7 }), { refresh: false });
    if (res.ok) setSlots(res.data);
  }

  async function book(values: PatientValues) {
    if (!selected) return toast.error("Select a slot first");
    const res = await run(() => bookSlotAction({ slotId: selected, ...values }), { success: "Appointment requested", refresh: false });
    if (res.ok) {
      setOpen(false);
      reset();
      setSlots(null);
      router.push(`/frontdesk/appointments/${res.data.id}`);
      router.refresh();
    } else {
      void search(); // the slot may have just been taken: show fresh availability
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><CalendarPlus /> Book appointment</Button></DialogTrigger>
      <DialogContent className="max-w-2xl" title="Book an appointment" description="Find an available slot, then enter the patient's details. The booking starts as Requested.">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field label="Provider" htmlFor="b-prov">
            <Select id="b-prov" value={providerId} onChange={(e) => setProviderId(e.target.value)}>
              <option value="">Any provider</option>
              {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="From date (7 days)" htmlFor="b-date">
            <Input id="b-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="flex items-end"><Button variant="secondary" onClick={search} disabled={pending}><Search /> Find slots</Button></div>
        </div>

        {slots ? (
          <div className="mt-4">
            {slots.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">No available slots for that search.</p>
            ) : (
              <ul className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-1" role="listbox" aria-label="Available slots">
                {slots.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button" role="option" aria-selected={selected === s.id}
                      onClick={() => setSelected(s.id)}
                      className={cn("flex w-full items-center justify-between gap-2 rounded px-3 py-2 text-left text-sm hover:bg-muted", selected === s.id && "bg-secondary ring-1 ring-primary")}
                    >
                      <span className="font-medium">{fmtDate(s.start_time)} · {fmtRange(s.start_time, s.end_time)}</span>
                      <span className="text-muted-foreground">{s.provider_name} · {s.specialty}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        <form noValidate onSubmit={handleSubmit(book)} className="mt-4 space-y-3 border-t pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Patient name" htmlFor="b-name" error={errors.patientName?.message}>
              <Input id="b-name" autoComplete="off" {...register("patientName")} />
            </Field>
            <Field label="Phone (optional)" htmlFor="b-phone" error={errors.patientPhone?.message}>
              <Input id="b-phone" type="tel" autoComplete="off" {...register("patientPhone")} />
            </Field>
          </div>
          <Field label="Notes (optional)" htmlFor="b-notes" error={errors.patientNotes?.message}>
            <Textarea id="b-notes" rows={2} {...register("patientNotes")} />
          </Field>
          <Button type="submit" disabled={pending || !selected}>Book selected slot</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
