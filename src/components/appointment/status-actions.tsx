"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Ban, CheckCheck, CircleCheck, LogIn, UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { transitionAppointmentAction } from "@/app/actions/appointments";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/label";
import { Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { cancelReasonSchema } from "@/lib/validation";
import type { AppointmentStatus } from "@/types/database";

type Props = {
  appointmentId: string;
  status: AppointmentStatus;
  startTime: string;
  role: "front_desk" | "provider";
  /** Provider viewing as the main scheduling provider (supporting providers cannot change status). */
  isMainProvider: boolean;
};

/**
 * Buttons are disabled when the move is not allowed from the current status. This is a UI
 * hint only: transition_appointment_status() re-validates everything in the database.
 */
export function StatusActions({ appointmentId, status, startTime, role, isMainProvider }: Props) {
  const { run, pending } = useAction();
  const [cancelOpen, setCancelOpen] = useState(false);
  const { register, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof cancelReasonSchema>>({
    resolver: zodResolver(cancelReasonSchema), defaultValues: { reason: "" },
  });

  const move = (next: AppointmentStatus, success: string, reason?: string) =>
    run(() => transitionAppointmentAction({ appointmentId, status: next, reason }), { success });

  // UI hint only (server re-checks against the database clock): re-evaluated every 30s.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const started = now >= Date.parse(startTime);

  if (role === "front_desk") {
    return (
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending || status !== "requested"} onClick={() => move("confirmed", "Appointment confirmed")}>
          <CircleCheck /> Confirm
        </Button>
        <Button variant="destructive" disabled={pending || !["requested", "confirmed"].includes(status)} onClick={() => setCancelOpen(true)}
          title={["requested", "confirmed"].includes(status) ? undefined : "Cancellation is only allowed before check-in"}>
          <Ban /> Cancel appointment
        </Button>
        <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <DialogContent title="Cancel this appointment?" description="The slot is released for other patients. The reason is recorded in the timeline.">
            <form
              noValidate
              className="space-y-3"
              onSubmit={handleSubmit(async (v) => {
                const res = await move("cancelled", "Appointment cancelled", v.reason);
                if (res.ok) { setCancelOpen(false); reset(); }
              })}
            >
              <Field label="Cancellation reason (required)" htmlFor="c-reason" error={errors.reason?.message}>
                <Textarea id="c-reason" rows={3} {...register("reason")} />
              </Field>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setCancelOpen(false)}>Keep appointment</Button>
                <Button type="submit" variant="destructive" disabled={pending}>Cancel appointment</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  if (!isMainProvider) {
    return <p className="text-sm text-muted-foreground">You are a supporting provider on this appointment. Only the scheduling provider can change its status.</p>;
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={pending || status !== "confirmed"} onClick={() => move("checked_in", "Patient checked in")}
        title={status === "confirmed" ? undefined : "The appointment must be confirmed first"}>
        <LogIn /> Mark checked in
      </Button>
      <Button disabled={pending || status !== "checked_in"} onClick={() => move("completed", "Appointment completed")}
        title={status === "checked_in" ? undefined : "The patient must be checked in first"}>
        <CheckCheck /> Mark completed
      </Button>
      <Button variant="outline" disabled={pending || status !== "confirmed" || !started} onClick={() => move("no_show", "Marked as no-show")}
        title={status !== "confirmed" ? "Only confirmed appointments can be no-shows" : !started ? "Available after the scheduled start time" : undefined}>
        <UserX /> Mark no-show
      </Button>
    </div>
  );
}
