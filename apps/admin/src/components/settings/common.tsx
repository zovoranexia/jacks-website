"use client";

import { Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError, reportError } from "@/lib/client-api";
import { titleCase } from "@/lib/format";
import { useAuth, type StaffUser } from "@/lib/stores";
import { Button } from "../ui/button";
import { Alert, Badge, TableSkeleton } from "../ui/data";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ConfirmDialog } from "../ui/dialog";
import { Field, Input } from "../ui/form";

/** Shared building blocks for the Marketing / Storefront / Settings / Users / Audit screens. */

export type Role = StaffUser["role"];
export const MONEY_RE = /^\d{1,8}(\.\d{1,2})?$/;
export const INT_RE = /^\d+$/;

export const useRole = () => useAuth((s) => s.user?.role);

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export const errMessage = (e: unknown, fallback = "Something went wrong") => (e instanceof ApiError ? e.message : fallback);

// ------------------------------------------------------------------ status badges
const STATUS_TONE: Record<string, string> = {
  ACTIVE: "green", LIVE: "green", SCHEDULED: "blue", EXPIRED: "neutral", ENDED: "neutral", EXHAUSTED: "amber", DISABLED: "red",
};
export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? "neutral"}>{titleCase(status)}</Badge>;
}

// ------------------------------------------------------------------ query state
export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="p-4">
      <Alert kind="error" title="Couldn't load this">
        <p>{errMessage(error, "The request failed.")}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>Try again</Button>
      </Alert>
    </div>
  );
}

export interface QueryLike<T> { isPending: boolean; isError: boolean; error: unknown; data: T | undefined; refetch: () => unknown }

/** Loading skeleton → error with retry → empty state → content. */
export function QueryBoundary<T>({ q, isEmpty, empty, rows, children }: { q: QueryLike<T>; isEmpty?: (d: T) => boolean; empty: ReactNode; rows?: number; children: (d: T) => ReactNode }) {
  if (q.isPending) return <TableSkeleton rows={rows} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const data = q.data as T;
  if (isEmpty?.(data)) return <>{empty}</>;
  return <>{children(data)}</>;
}

// ------------------------------------------------------------------ search box
export function SearchInput({ value, onChange, label, placeholder, className }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; className?: string }) {
  return (
    <div className={`relative ${className ?? "w-full sm:w-72"}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input type="search" aria-label={label} placeholder={placeholder ?? label} value={value} onChange={(e) => onChange(e.target.value)} className="pl-9" />
    </div>
  );
}

// ------------------------------------------------------------------ dialogs
/** Dialog + <form> with a Cancel/Save footer and an inline error. The caller mounts it only while open. */
export function FormDialog({
  title, description, wide, saving, submitLabel = "Save", error, onClose, onSubmit, disabled, children,
}: {
  title: string; description?: string; wide?: boolean; saving?: boolean; submitLabel?: string; error?: string | null;
  onClose: () => void; onSubmit: () => void; disabled?: boolean; children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !saving) onClose(); }}>
      <DialogContent wide={wide} onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description ?? "Fields marked with * are required."}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="space-y-4">
          {children}
          {error && <Alert kind="error">{error}</Alert>}
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" loading={saving} disabled={disabled}>{submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirm-and-delete: runs `run`, then `done`; API refusals (e.g. 409) are shown as a toast. */
export function DeleteConfirm({ target, onClose, title, description, run, done }: {
  target: unknown | null; onClose: () => void; title: string; description: ReactNode; run: () => Promise<unknown>; done: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <ConfirmDialog
      open={!!target} onOpenChange={(v) => { if (!v && !busy) onClose(); }} title={title} description={description}
      confirmLabel="Delete" destructive loading={busy}
      onConfirm={async () => {
        setBusy(true);
        try {
          await run();
          done();
          onClose();
        } catch (e) {
          reportError(e);
          onClose();
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

// ------------------------------------------------------------------ schedule + link helpers
export function ScheduleFields({ startsAt, endsAt, onChange, idPrefix, error }: { startsAt: string; endsAt: string; onChange: (v: { startsAt: string; endsAt: string }) => void; idPrefix: string; error?: string }) {
  return (
    <div className="space-y-1.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Starts (Dili time)" htmlFor={`${idPrefix}-starts`} hint="Leave blank to start immediately.">
          <Input id={`${idPrefix}-starts`} type="datetime-local" value={startsAt} onChange={(e) => onChange({ startsAt: e.target.value, endsAt })} />
        </Field>
        <Field label="Ends (Dili time)" htmlFor={`${idPrefix}-ends`} hint="Leave blank to run until switched off.">
          <Input id={`${idPrefix}-ends`} type="datetime-local" value={endsAt} onChange={(e) => onChange({ startsAt, endsAt: e.target.value })} aria-invalid={!!error} />
        </Field>
      </div>
      {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

/** Same rule as the API: an internal path ("/shop") or an https:// URL. Returns an error message or null. */
export function linkError(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  if (s.startsWith("/") && !s.startsWith("//")) return null;
  if (/^https:\/\//i.test(s)) return null;
  return "Use an internal path like /shop or a full https:// URL";
}

export function TranslationNote() {
  return <p className="text-xs text-muted-foreground">Clearing a language here does not delete its saved translation; edit the text instead.</p>;
}

/** "12.50" → cents (integer) for exact comparisons. */
export const toCents = (s: string) => Math.round(parseFloat(s) * 100);
