"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { createRecurringSlotsAction, createSlotAction } from "@/app/actions/slots";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { TBody, TD, TH, THead, TR, Table } from "@/components/ui/table";
import { useAction } from "@/hooks/use-action";
import { fmtDateTime, fmtTime, WEEKDAYS } from "@/lib/time";
import { cn } from "@/lib/utils";
import { createSlotSchema, recurringSlotsSchema } from "@/lib/validation";
import type { RecurringResult } from "@/types/database";

type SingleValues = z.infer<typeof createSlotSchema>;
type RecurringValues = z.infer<typeof recurringSlotsSchema>;

export function CreateSlotForm({ providerId, today }: { providerId: string; today: string }) {
  const { run, pending } = useAction();
  const { register, handleSubmit, formState: { errors } } = useForm<SingleValues>({
    resolver: zodResolver(createSlotSchema),
    defaultValues: { providerId, date: today, time: "09:00", durationMinutes: 30 },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a single slot</CardTitle>
        <CardDescription>Clinic time. Overlapping slots for the same provider are rejected.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="grid gap-3 sm:grid-cols-[minmax(8.5rem,1.4fr)_minmax(6.5rem,1fr)_minmax(4.5rem,0.8fr)_auto]"
          onSubmit={handleSubmit((v) => run(() => createSlotAction(v), { success: "Slot created" }))}
        >
          <input type="hidden" {...register("providerId")} />
          <Field label="Date" htmlFor="s-date" error={errors.date?.message}>
            <Input id="s-date" type="date" {...register("date")} />
          </Field>
          <Field label="Start time" htmlFor="s-time" error={errors.time?.message}>
            <Input id="s-time" type="time" {...register("time")} />
          </Field>
          <Field label="Duration (min)" htmlFor="s-dur" error={errors.durationMinutes?.message}>
            <Input id="s-dur" type="number" min={5} max={480} step={5} {...register("durationMinutes", { valueAsNumber: true })} />
          </Field>
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={pending}>Create slot</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function RecurringSlotsForm({ providerId, today }: { providerId: string; today: string }) {
  const { run, pending } = useAction();
  const [report, setReport] = useState<RecurringResult | null>(null);
  const {
    register, handleSubmit, control, setValue, formState: { errors },
  } = useForm<RecurringValues>({
    resolver: zodResolver(recurringSlotsSchema),
    defaultValues: {
      providerId, fromDate: today, toDate: today, weekdays: [1, 2, 3, 4, 5],
      blocks: [{ start: "09:00", end: "12:00" }], durationMinutes: 30,
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "blocks" });
  const weekdays = useWatch({ control, name: "weekdays" });

  function toggleDay(day: number) {
    setValue("weekdays", weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day].sort(), { shouldValidate: true });
  }

  async function onSubmit(values: RecurringValues) {
    const res = await run(() => createRecurringSlotsAction(values));
    if (res.ok) {
      setReport(res.data);
      const { created, skipped } = res.data;
      const { toast } = await import("sonner");
      toast.success(`${created.length} slot${created.length === 1 ? "" : "s"} created, ${skipped.length} skipped`);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Bulk-create recurring slots</CardTitle>
        <CardDescription>
          Repeats the time blocks on the selected weekdays (clinic time, max 90 days, max 500 slots). Conflicting slots are skipped and reported.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
          <input type="hidden" {...register("providerId")} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="From" htmlFor="r-from" error={errors.fromDate?.message}>
              <Input id="r-from" type="date" {...register("fromDate")} />
            </Field>
            <Field label="To" htmlFor="r-to" error={errors.toDate?.message}>
              <Input id="r-to" type="date" {...register("toDate")} />
            </Field>
            <Field label="Slot duration (min)" htmlFor="r-dur" error={errors.durationMinutes?.message}>
              <Input id="r-dur" type="number" min={5} max={480} step={5} {...register("durationMinutes", { valueAsNumber: true })} />
            </Field>
          </div>

          <Field label="Weekdays" error={errors.weekdays?.message}>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Weekdays">
              {WEEKDAYS.map((d) => {
                const on = weekdays.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDay(d.value)}
                    className={cn(
                      "h-8 w-12 rounded-md border text-xs font-medium transition-colors",
                      on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                    )}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </Field>

          <div className="space-y-2">
            <p className="text-sm font-medium">Time blocks</p>
            {fields.map((f, i) => (
              <div key={f.id} className="flex flex-wrap items-start gap-2">
                <Field label="Start" htmlFor={`b-s-${i}`} error={errors.blocks?.[i]?.start?.message} className="w-32">
                  <Input id={`b-s-${i}`} type="time" {...register(`blocks.${i}.start`)} />
                </Field>
                <Field label="End" htmlFor={`b-e-${i}`} error={errors.blocks?.[i]?.end?.message} className="w-32">
                  <Input id={`b-e-${i}`} type="time" {...register(`blocks.${i}.end`)} />
                </Field>
                {fields.length > 1 ? (
                  <Button type="button" variant="ghost" size="icon" className="mt-6" aria-label="Remove time block" onClick={() => remove(i)}>
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
            ))}
            {errors.blocks?.message ? <p role="alert" className="text-xs text-destructive">{errors.blocks.message}</p> : null}
            {fields.length < 6 ? (
              <Button type="button" variant="outline" size="sm" onClick={() => append({ start: "14:00", end: "17:00" })}>
                <Plus /> Add time block
              </Button>
            ) : null}
          </div>

          <Button type="submit" disabled={pending}>Generate slots</Button>
        </form>

        {report ? <GenerationReport report={report} /> : null}
      </CardContent>
    </Card>
  );
}

function GenerationReport({ report }: { report: RecurringResult }) {
  return (
    <div className="mt-5 space-y-3 border-t pt-4" aria-live="polite">
      <div className="flex gap-2">
        <Badge tone="green">{report.created.length} created</Badge>
        <Badge tone={report.skipped.length ? "amber" : "neutral"}>{report.skipped.length} skipped</Badge>
      </div>
      {report.skipped.length > 0 ? (
        <div className="max-h-64 overflow-y-auto rounded-md border">
          <Table>
            <THead><TR><TH>Slot</TH><TH>Reason skipped</TH></TR></THead>
            <TBody>
              {report.skipped.map((s) => (
                <TR key={s.start_time}>
                  <TD>{fmtDateTime(s.start_time)}–{fmtTime(s.end_time)}</TD>
                  <TD>{s.reason}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      ) : null}
      {report.created.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Show created slots</summary>
          <ul className="mt-2 grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">
            {report.created.map((c) => <li key={c.id}>{fmtDateTime(c.start_time)}–{fmtTime(c.end_time)}</li>)}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
