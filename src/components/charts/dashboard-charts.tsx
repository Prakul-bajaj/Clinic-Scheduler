"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { STATUS_COLOR, STATUS_LABEL } from "@/lib/status";
import type { AppointmentStatus } from "@/types/database";

const BRAND = "var(--chart-brand)";
const AXIS = { fontSize: 12, fill: "var(--chart-axis)" };
const TIP = { borderRadius: 12, border: "1px solid var(--border)", background: "var(--card)", color: "var(--foreground)", boxShadow: "var(--shadow-pop)", fontSize: 12 };

type ProviderPoint = { name: string; total: number };
type StatusPoint = { status: AppointmentStatus; total: number };
type RatePoint = { week: string; rate: number; noShows: number; total: number };

function ChartCard({ title, description, children, summary }: { title: string; description: string; children: React.ReactNode; summary: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-64" role="img" aria-label={summary}>{children}</div>
        <p className="sr-only">{summary}</p>
      </CardContent>
    </Card>
  );
}

export function DashboardCharts({
  byProvider, byStatus, noShowRate, rangeLabel,
}: { byProvider: ProviderPoint[]; byStatus: StatusPoint[]; noShowRate: RatePoint[]; rangeLabel: string }) {
  const statusData = byStatus.map((s) => ({ ...s, label: STATUS_LABEL[s.status] }));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard
        title="Appointments by provider"
        description={`Non-cancelled, ${rangeLabel}`}
        summary={byProvider.map((p) => `${p.name}: ${p.total}`).join(", ") || "No data"}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={byProvider} layout="vertical" margin={{ left: 8, right: 16 }}>
            <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
            <XAxis type="number" allowDecimals={false} tick={AXIS} />
            <YAxis type="category" dataKey="name" width={120} tick={AXIS} />
            <Tooltip itemStyle={{ color: "var(--foreground)" }} labelStyle={{ color: "var(--muted-foreground)" }} cursor={{ fill: "var(--chart-cursor)" }} contentStyle={TIP} />
            <Bar dataKey="total" name="Appointments" fill={BRAND} radius={[0, 8, 8, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Appointments by status"
        description={rangeLabel}
        summary={statusData.map((s) => `${s.label}: ${s.total}`).join(", ")}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={statusData} margin={{ right: 16 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="label" tick={AXIS} interval={0} />
            <YAxis allowDecimals={false} tick={AXIS} />
            <Tooltip itemStyle={{ color: "var(--foreground)" }} labelStyle={{ color: "var(--muted-foreground)" }} cursor={{ fill: "var(--chart-cursor)" }} contentStyle={TIP} />
            <Bar dataKey="total" name="Appointments" radius={[8, 8, 0, 0]} maxBarSize={44}>
              {statusData.map((s) => <Cell key={s.status} fill={STATUS_COLOR[s.status]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="lg:col-span-2">
        <ChartCard
          title="Weekly no-show rate"
          description="Last 8 weeks (Mon–Sun, clinic time). No-shows ÷ non-cancelled appointments whose start has passed."
          summary={noShowRate.map((r) => `Week of ${r.week}: ${r.rate}%`).join(", ")}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={noShowRate} margin={{ right: 16, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="week" tick={AXIS} />
              <YAxis unit="%" domain={[0, (max: number) => Math.max(10, Math.ceil(max / 10) * 10)]} tick={AXIS} />
              <Tooltip
                itemStyle={{ color: "var(--foreground)" }}
                labelStyle={{ color: "var(--muted-foreground)" }}
                contentStyle={TIP}
                formatter={(value, _name, item) => [`${value}% (${item.payload.noShows} of ${item.payload.total})`, "No-show rate"]}
                labelFormatter={(l) => `Week of ${l}`}
              />
              <Line type="monotone" dataKey="rate" stroke="#dc2626" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: "var(--card)" }} activeDot={{ r: 6 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
}
