"use client";

import { Table2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from "@/components/ui/data";
import { Button } from "@/components/ui/button";
import { usd } from "@/lib/format";

/**
 * Colour roles (see references/palette.md of the dataviz method):
 *  - ONE series  → Jack's brand green in its text-safe step (#4E7A00 is ≥5:1 on white; the bright #9AC92B is only ~2:1 for marks).
 *  - Categories  → fixed slots from the validated categorical palette, assigned by entity (never by rank), so a payment
 *                  method keeps its colour on every chart. Slots 1–3 validate all-pairs in light mode.
 *  Text always uses text tokens, never the series colour.
 */
export const SERIES = "#4E7A00";
export const METHOD_COLOR: Record<string, string> = { BANK_TRANSFER_BNCTL: "#2a78d6", MOSAN: "#eb6834", TPAY: "#1baf7a" };
export const FULFIL_COLOR: Record<string, string> = { PICKUP: "#2a78d6", DELIVERY: "#eb6834" };
const GRID = "hsl(214 12% 90%)";
const AXIS = "hsl(0 0% 38%)";

export const compactUsd = (v: number) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `$${Math.round(v)}`);
export const shortDate = (d: string) => { const [, m, day] = d.split("-"); return `${Number(day)} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m) - 1]}`; };
export const monthLabel = (m: string) => { const [y, mm] = m.split("-"); return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(mm) - 1]} ${y!.slice(2)}`; };

/** Hover card shared by every chart (one component → one look). */
export function ChartTooltip({ active, payload, label, title, rows }: { active?: boolean; payload?: { payload: Record<string, unknown> }[]; label?: string; title?: (l: string, p: Record<string, unknown>) => string; rows: (p: Record<string, unknown>) => [string, string][] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0]!.payload;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold">{title ? title(label ?? "", p) : label}</p>
      {rows(p).map(([k, v]) => (
        <p key={k} className="flex justify-between gap-6"><span className="text-muted-foreground">{k}</span><span className="tnum font-semibold">{v}</span></p>
      ))}
    </div>
  );
}

/** Card with a "view as table" toggle: every chart has a non-visual twin (accessibility, copy/paste). */
export function ChartCard({ title, description, table, children, className, height = 260 }: { title: string; description?: string; table: { head: string[]; rows: ReactNode[][] }; children: ReactNode; className?: string; height?: number }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className={className}>
      <CardHeader>
        <div><CardTitle>{title}</CardTitle>{description && <CardDescription>{description}</CardDescription>}</div>
        <Button variant="ghost" size="sm" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}><Table2 /> {asTable ? "Chart" : "Table"}</Button>
      </CardHeader>
      <CardContent>
        {asTable ? (
          <div className="max-h-[300px] overflow-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b">{table.head.map((h, i) => <th key={h} className={`h-9 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
              <tbody>{table.rows.map((r, i) => <tr key={i} className="border-b last:border-0">{r.map((c, j) => <td key={j} className={`px-2 py-2 ${j ? "tnum text-right" : ""}`}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : (
          <div style={{ height }}>{children}</div>
        )}
      </CardContent>
    </Card>
  );
}

const axisProps = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: AXIS } } as const;

/** Thin vertical bars, 4px rounded data-ends, recessive grid. */
export function RevenueBars({ data, xKey, xFormat, tooltipTitle }: { data: { revenue: string; orders: number; [k: string]: unknown }[]; xKey: string; xFormat: (v: string) => string; tooltipTitle: (v: string) => string }) {
  const rows = data.map((d) => ({ ...d, v: Number(d.revenue) }));
  if (!rows.some((r) => r.v > 0)) return <EmptyState title="No sales in this period" hint="Paid orders will appear here." />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={rows.length > 20 ? "18%" : "30%"}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={xKey} {...axisProps} tickFormatter={xFormat} interval="preserveStartEnd" minTickGap={18} />
        <YAxis {...axisProps} tickFormatter={compactUsd} width={44} />
        <Tooltip cursor={{ fill: "hsl(76 52% 92% / .6)" }} content={<ChartTooltip title={(_, p) => tooltipTitle(String(p[xKey]))} rows={(p) => [["Revenue", usd(p.revenue as string)], ["Orders", String(p.orders)]]} />} />
        <Bar dataKey="v" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Horizontal bars with the value written at the end of each bar (direct labels, no legend needed for one measure). */
export function HBars({ data, format, colorFor }: { data: { name: string; value: number; key?: string; sub?: string }[]; format: (v: number) => string; colorFor?: (key: string) => string }) {
  if (!data.length) return <EmptyState title="Nothing to show yet" />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 64, left: 0, bottom: 0 }} barCategoryGap="28%">
        <XAxis type="number" hide domain={[0, "dataMax"]} />
        <YAxis type="category" dataKey="name" {...axisProps} width={128} tick={{ fontSize: 12, fill: "hsl(0 0% 7%)" }} />
        <Tooltip cursor={{ fill: "hsl(214 12% 96%)" }} content={<ChartTooltip title={(_, p) => String(p.name)} rows={(p) => [["Value", format(p.value as number)], ...(p.sub ? ([["", String(p.sub)]] as [string, string][]) : [])]} />} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false} label={{ position: "right", fontSize: 11, fill: "hsl(0 0% 7%)", formatter: (v: number) => format(v) }}>
          {data.map((d) => <Cell key={d.name} fill={d.key && colorFor ? colorFor(d.key) : SERIES} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Two-segment split bar (e.g. pickup vs delivery) with a legend — ≥2 series always get one. */
export function SplitBar({ parts, format }: { parts: { key: string; label: string; value: number; color: string }[]; format: (v: number) => string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <EmptyState title="Nothing to show yet" />;
  return (
    <div className="flex h-full flex-col justify-center gap-4">
      <div className="flex h-8 w-full overflow-hidden rounded-md" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
        {parts.map((p) => <div key={p.key} style={{ width: `${(p.value / total) * 100}%`, background: p.color, marginRight: 2 }} title={`${p.label}: ${format(p.value)}`} className="last:!mr-0" />)}
      </div>
      <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: p.color }} aria-hidden /><span>{p.label}</span><span className="tnum font-semibold">{format(p.value)}</span><span className="tnum text-muted-foreground">({Math.round((p.value / total) * 100)}%)</span></li>
        ))}
      </ul>
    </div>
  );
}
