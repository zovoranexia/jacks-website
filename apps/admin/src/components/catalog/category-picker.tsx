"use client";

import { useState } from "react";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import type { FlatCategory } from "./types";

/** Multi-select of categories (tree-indented) with a radio to choose the primary one among the selected. */
export function CategoryPicker({ options, selected, primary, onChange, invalid, id }: {
  options: FlatCategory[]; selected: string[]; primary: string; onChange: (selected: string[], primary: string) => void; invalid?: boolean; id: string;
}) {
  const [filter, setFilter] = useState("");
  const shown = filter.trim() ? options.filter((o) => o.label.toLowerCase().includes(filter.trim().toLowerCase())) : options;

  const toggle = (cid: string, on: boolean) => {
    const next = on ? [...selected, cid] : selected.filter((x) => x !== cid);
    onChange(next, next.includes(primary) ? primary : (next[0] ?? ""));
  };

  return (
    <div className={cn("rounded-md border bg-background", invalid && "border-destructive")} role="group" aria-labelledby={`${id}-label`}>
      {options.length > 8 && (
        <div className="border-b p-2"><Input aria-label="Filter categories" placeholder="Filter categories…" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
      )}
      <ul className="max-h-64 divide-y overflow-y-auto">
        {shown.length === 0 && <li className="p-3 text-sm text-muted-foreground">No categories match.</li>}
        {shown.map((o) => {
          const on = selected.includes(o.id);
          return (
            <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm" style={{ paddingLeft: `${0.75 + o.depth * 1.25}rem` }}>
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={on} onChange={(e) => toggle(o.id, e.target.checked)} />
                <span className="truncate">{o.name}{!o.category.isActive && <span className="ml-1.5 text-xs text-muted-foreground">(hidden)</span>}</span>
              </label>
              {on && selected.length > 1 && (
                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                  <input type="radio" name={`${id}-primary`} className="h-3.5 w-3.5" checked={primary === o.id} onChange={() => onChange(selected, o.id)} />
                  Primary
                </label>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
