"use client";

import {
  createColumnHelper, flexRender, getCoreRowModel, useReactTable, type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TBody, TD, TH, THead, TR, Table } from "@/components/ui/table";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/status";
import { fmtDate, fmtRange } from "@/lib/time";
import type { AppointmentListRow } from "@/types/database";

const col = createColumnHelper<AppointmentListRow>();
type SortKey = "start_time" | "status" | "provider";

/**
 * Presentational table: sorting and pagination are SERVER-SIDE (manual*), expressed in the
 * URL query string. The page re-renders on the server with the matching RPC call.
 */
export function AppointmentsTable({
  rows, total, page, pageSize, sort, dir, detailBase, showProvider = true,
}: {
  rows: AppointmentListRow[]; total: number; page: number; pageSize: number;
  sort: SortKey; dir: "asc" | "desc"; detailBase: string; showProvider?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    router.push(`?${next.toString()}`);
  };

  const sorting: SortingState = [{ id: sort, desc: dir === "desc" }];
  const toggleSort = (id: SortKey) =>
    go({ sort: id, dir: sort === id && dir === "asc" ? "desc" : "asc", page: null });

  const columns = useMemo(
    () => [
      col.accessor("patient_name", {
        header: "Patient", enableSorting: false,
        cell: (c) => (
          <Link href={`${detailBase}/${c.row.original.id}`} className="font-medium text-primary hover:underline">
            {c.getValue()}
          </Link>
        ),
      }),
      ...(showProvider
        ? [col.accessor("provider_name", {
            id: "provider", header: "Provider",
            cell: (c) => (
              <span>
                {c.getValue()}
                {c.row.original.is_supporting ? <Badge tone="violet" className="ml-2">Supporting</Badge> : null}
              </span>
            ),
          })]
        : []),
      col.accessor("start_time", { id: "start_time", header: "Date", cell: (c) => fmtDate(c.getValue()) }),
      col.display({ id: "time", header: "Time", enableSorting: false, cell: (c) => fmtRange(c.row.original.start_time, c.row.original.end_time) }),
      col.accessor("status", {
        id: "status", header: "Status",
        cell: (c) => <Badge tone={STATUS_TONE[c.getValue()]}>{STATUS_LABEL[c.getValue()]}</Badge>,
      }),
    ],
    [detailBase, showProvider],
  );

  // eslint-disable-next-line react-hooks/incompatible-library -- manual (server-side) sorting/pagination only
  const table = useReactTable({
    data: rows, columns, getCoreRowModel: getCoreRowModel(),
    manualPagination: true, manualSorting: true, rowCount: total, state: { sorting },
  });

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);

  if (total === 0) {
    return <EmptyState title="No appointments match" description="Try clearing a filter or searching for a different name." />;
  }

  return (
    <div className="rounded-xl border bg-card">
      <Table>
        <THead>
          {table.getHeaderGroups().map((hg) => (
            <TR key={hg.id} className="hover:bg-transparent">
              {hg.headers.map((h) => {
                const sortable = h.column.id === "start_time" || h.column.id === "status" || h.column.id === "provider";
                const active = sorting[0]?.id === h.column.id;
                return (
                  <TH key={h.id} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}>
                    {sortable ? (
                      <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-foreground" onClick={() => toggleSort(h.column.id as SortKey)}>
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {active ? (dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ArrowUpDown className="size-3 opacity-50" />}
                      </button>
                    ) : flexRender(h.column.columnDef.header, h.getContext())}
                  </TH>
                );
              })}
            </TR>
          ))}
        </THead>
        <TBody>
          {table.getRowModel().rows.map((r) => (
            <TR key={r.id}>
              {r.getVisibleCells().map((c) => <TD key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</TD>)}
            </TR>
          ))}
        </TBody>
      </Table>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2.5 text-sm">
        <p className="text-muted-foreground" aria-live="polite">
          Showing {first}–{last} of <span className="font-medium text-foreground">{total}</span> appointment{total === 1 ? "" : "s"}
        </p>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Page {page} of {pages}</span>
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => go({ page: String(page - 1) })}><ChevronLeft /> Prev</Button>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => go({ page: String(page + 1) })}>Next <ChevronRight /></Button>
        </div>
      </div>
    </div>
  );
}
