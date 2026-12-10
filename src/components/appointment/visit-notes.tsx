"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { addVisitNoteAction, updateVisitNoteAction } from "@/app/actions/notes";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useAction } from "@/hooks/use-action";
import { fmtDateTime } from "@/lib/time";
import { noteFormSchema } from "@/lib/validation";

export type NoteView = {
  id: string; authorName: string; content: string; createdAt: string; updatedAt: string; mine: boolean;
};
type Values = z.infer<typeof noteFormSchema>;

function NoteEditor({
  initial, submitLabel, onSubmit, onCancel,
}: { initial: string; submitLabel: string; onSubmit: (v: Values) => Promise<boolean>; onCancel?: () => void }) {
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(noteFormSchema), defaultValues: { content: initial },
  });
  return (
    <form noValidate className="space-y-2" onSubmit={handleSubmit(async (v) => { if (await onSubmit(v)) reset({ content: v.content }); })}>
      <Field label="Visit note" htmlFor={`note-${submitLabel}-${initial.length}`} error={errors.content?.message}>
        <Textarea id={`note-${submitLabel}-${initial.length}`} rows={4} placeholder="Observations, treatment details…" {...register("content")} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isSubmitting}>{submitLabel}</Button>
        {onCancel ? <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button> : null}
      </div>
    </form>
  );
}

export function VisitNotes({ appointmentId, notes, canWrite }: { appointmentId: string; notes: NoteView[]; canWrite: boolean }) {
  const { run } = useAction();
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      {notes.length === 0 ? <p className="text-sm text-muted-foreground">No visit notes yet.</p> : (
        <ol className="space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg border bg-muted/40 p-3">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span><span className="font-medium text-foreground">{n.authorName}</span> · {fmtDateTime(n.createdAt)}{n.updatedAt !== n.createdAt ? ` · edited ${fmtDateTime(n.updatedAt)}` : ""}</span>
                {n.mine && editing !== n.id ? (
                  <Button variant="ghost" size="sm" onClick={() => setEditing(n.id)}><Pencil /> Edit</Button>
                ) : null}
              </div>
              {editing === n.id ? (
                <NoteEditor initial={n.content} submitLabel="Save changes" onCancel={() => setEditing(null)}
                  onSubmit={async (v) => { const r = await run(() => updateVisitNoteAction({ noteId: n.id, content: v.content }), { success: "Note updated" }); if (r.ok) setEditing(null); return r.ok; }} />
              ) : <p className="whitespace-pre-wrap text-sm">{n.content}</p>}
            </li>
          ))}
        </ol>
      )}
      {canWrite ? (
        <div className="border-t pt-4">
          <NoteEditor initial="" submitLabel="Add note"
            onSubmit={async (v) => (await run(() => addVisitNoteAction({ appointmentId, content: v.content }), { success: "Note added" })).ok} />
        </div>
      ) : null}
    </div>
  );
}
