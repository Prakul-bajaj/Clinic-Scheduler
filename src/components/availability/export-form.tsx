"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";

export function ExportForm({
  providers, defaultProviderId, today,
}: { providers: { id: string; name: string }[]; defaultProviderId?: string; today: string }) {
  const [date, setDate] = useState(today);
  const [providerId, setProviderId] = useState(defaultProviderId ?? "all");
  const href = `/api/export/schedule?date=${encodeURIComponent(date)}&providerId=${encodeURIComponent(providerId)}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Export a day&apos;s schedule (CSV)</CardTitle>
        <CardDescription>Slots and their appointments for one clinic day.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date" htmlFor="x-date"><Input id="x-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Provider" htmlFor="x-prov">
            <Select id="x-prov" value={providerId} onChange={(e) => setProviderId(e.target.value)}>
              <option value="all">All providers</option>
              {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <div className="flex items-end">
            <Button asChild className="w-full" disabled={!date}>
              <a href={href} download><Download /> Download CSV</a>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
