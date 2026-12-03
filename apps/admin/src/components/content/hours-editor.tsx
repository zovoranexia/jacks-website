"use client";

import { Input, Switch } from "../ui/form";

export interface DayHours { dayOfWeek: number; isClosed: boolean; opensAt: string; closesAt: string }

/** API day numbers (0 = Sunday) in the order staff expect to read them. */
const ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DEFAULT_OPEN = "09:00";
const DEFAULT_CLOSE = "18:00";

/** Server rows (possibly missing days) → exactly 7 editable entries. */
export function toDayHours(rows: { dayOfWeek: number; opensAt: string | null; closesAt: string | null; isClosed: boolean }[] | undefined): DayHours[] {
  return Array.from({ length: 7 }, (_, d) => {
    const r = rows?.find((x) => x.dayOfWeek === d);
    return r ? { dayOfWeek: d, isClosed: r.isClosed, opensAt: r.opensAt?.slice(0, 5) ?? "", closesAt: r.closesAt?.slice(0, 5) ?? "" } : { dayOfWeek: d, isClosed: true, opensAt: "", closesAt: "" };
  });
}

/** Per-day error messages keyed by dayOfWeek. */
export function validateHours(hours: DayHours[]): Record<number, string> {
  const out: Record<number, string> = {};
  for (const h of hours) {
    if (h.isClosed) continue;
    if (!h.opensAt || !h.closesAt) out[h.dayOfWeek] = "Set both opening and closing times";
    else if (h.closesAt <= h.opensAt) out[h.dayOfWeek] = "Closing time must be after opening time";
  }
  return out;
}

export function HoursEditor({ value, onChange, errors }: { value: DayHours[]; onChange: (v: DayHours[]) => void; errors: Record<number, string> }) {
  const set = (d: number, p: Partial<DayHours>) => onChange(value.map((h) => (h.dayOfWeek === d ? { ...h, ...p } : h)));
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Opening hours</legend>
      <p className="text-xs text-muted-foreground">All times are <strong>Dili time</strong> (UTC+9), 24-hour clock. Customers see these on the storefront and the &quot;open now&quot; badge follows them.</p>
      <div className="divide-y rounded-lg border bg-background">
        {ORDER.map((d) => {
          const h = value.find((x) => x.dayOfWeek === d)!;
          const err = errors[d];
          return (
            <div key={d} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
              <span className="w-24 text-sm font-medium">{DAY[d]}</span>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={h.isClosed} aria-label={`${DAY[d]} closed`} onCheckedChange={(c) => set(d, c ? { isClosed: true } : { isClosed: false, opensAt: h.opensAt || DEFAULT_OPEN, closesAt: h.closesAt || DEFAULT_CLOSE })} />
                Closed
              </label>
              <div className="flex items-center gap-2">
                <Input type="time" aria-label={`${DAY[d]} opens`} value={h.opensAt} disabled={h.isClosed} onChange={(e) => set(d, { opensAt: e.target.value })} className="w-32" aria-invalid={!!err} />
                <span aria-hidden className="text-muted-foreground">to</span>
                <Input type="time" aria-label={`${DAY[d]} closes`} value={h.closesAt} disabled={h.isClosed} onChange={(e) => set(d, { closesAt: e.target.value })} className="w-32" aria-invalid={!!err} />
              </div>
              {err && <p role="alert" className="basis-full text-xs font-medium text-destructive">{err}</p>}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
