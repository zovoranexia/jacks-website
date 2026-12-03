"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import { LOCALES } from "@jackstl/shared";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Input, Label, Textarea } from "./ui/form";

export interface TField {
  key: string;
  label: string;
  type?: "text" | "textarea";
  /** required in English (the fallback language) — other languages may leave it blank */
  required?: boolean;
  maxLength?: number;
  rows?: number;
  hint?: string;
}

/** { en: { title: "…", description: "…" }, th: { … } } */
export type TValue = Record<string, Record<string, string>>;

/** API array → editor state */
export function toTValue<T extends { locale: string }>(rows: T[] | undefined, fields: TField[]): TValue {
  const out: TValue = {};
  for (const r of rows ?? []) {
    out[r.locale] = Object.fromEntries(fields.map((f) => [f.key, String((r as Record<string, unknown>)[f.key] ?? "")]));
  }
  return out;
}

/**
 * Editor state → API array. A language is sent only if it has its required field(s) filled
 * (so half-typed languages are skipped instead of failing validation).
 */
export function fromTValue(value: TValue, fields: TField[]): Record<string, string>[] {
  const required = fields.filter((f) => f.required);
  return Object.entries(value)
    .filter(([, v]) => required.every((f) => (v[f.key] ?? "").trim()) && (required.length > 0 || Object.values(v).some((x) => x.trim())))
    .map(([locale, v]) => ({ locale, ...Object.fromEntries(fields.filter((f) => (v[f.key] ?? "").trim() !== "").map((f) => [f.key, v[f.key]!.trim()])) }));
}

/** Validation message when English is missing, else null. */
export function englishError(value: TValue, fields: TField[]): string | null {
  const en = value.en ?? {};
  const missing = fields.filter((f) => f.required && !(en[f.key] ?? "").trim());
  return missing.length ? `English: ${missing.map((m) => m.label).join(", ")} ${missing.length > 1 ? "are" : "is"} required (it's the fallback for every other language)` : null;
}

/**
 * One tab per ASEAN language. English is mandatory and first; a green dot marks languages that have content,
 * so it's obvious at a glance which translations are still missing.
 */
export function TranslationTabs({ value, onChange, fields, idPrefix = "tr" }: { value: TValue; onChange: (v: TValue) => void; fields: TField[]; idPrefix?: string }) {
  const [active, setActive] = useState("en");
  const filled = (code: string) => fields.some((f) => (value[code]?.[f.key] ?? "").trim());
  const complete = (code: string) => fields.filter((f) => f.required).every((f) => (value[code]?.[f.key] ?? "").trim()) && filled(code);
  const set = (code: string, key: string, v: string) => onChange({ ...value, [code]: { ...(value[code] ?? {}), [key]: v } });
  const loc = LOCALES.find((l) => l.code === active)!;

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Languages" className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
        {LOCALES.map((l) => (
          <button
            key={l.code} role="tab" type="button" aria-selected={active === l.code} onClick={() => setActive(l.code)}
            className={cn("flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors", active === l.code ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {l.code.toUpperCase()}
            <span className={cn("h-1.5 w-1.5 rounded-full", complete(l.code) ? "bg-brand-ink" : filled(l.code) ? "bg-amber-500" : "bg-transparent ring-1 ring-muted-foreground/40")} aria-label={complete(l.code) ? "translated" : filled(l.code) ? "incomplete" : "empty"} />
          </button>
        ))}
      </div>

      <div role="tabpanel" className="space-y-3 rounded-lg border bg-background p-4" lang={active}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">{loc.englishName} <span className="font-normal text-muted-foreground">· {loc.nativeName}</span></p>
          {active !== "en" && (
            <Button variant="ghost" size="sm" onClick={() => onChange({ ...value, [active]: { ...(value.en ?? {}) } })} title="Fill this language with the English text as a starting point">
              <Copy /> Copy from English
            </Button>
          )}
        </div>
        {fields.map((f) => {
          const id = `${idPrefix}-${active}-${f.key}`;
          const v = value[active]?.[f.key] ?? "";
          return (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={id}>{f.label}{f.required && active === "en" && <span className="ml-0.5 text-destructive" aria-hidden>*</span>}</Label>
              {f.type === "textarea" ? (
                <Textarea id={id} rows={f.rows ?? 4} maxLength={f.maxLength} value={v} onChange={(e) => set(active, f.key, e.target.value)} placeholder={active !== "en" ? value.en?.[f.key] : undefined} />
              ) : (
                <Input id={id} maxLength={f.maxLength} value={v} onChange={(e) => set(active, f.key, e.target.value)} placeholder={active !== "en" ? value.en?.[f.key] : undefined} />
              )}
              {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
            </div>
          );
        })}
        {active !== "en" && <p className="text-xs text-muted-foreground">Leave blank to show the English text to {loc.englishName} visitors.</p>}
      </div>
    </div>
  );
}
