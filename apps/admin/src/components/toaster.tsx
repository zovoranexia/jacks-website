"use client";

import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useToasts } from "@/lib/stores";

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role={t.kind === "error" ? "alert" : "status"} className="pointer-events-auto flex items-start gap-3 rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-lg animate-in fade-in slide-in-from-bottom-2">
          {t.kind === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" /> : t.kind === "error" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />}
          <span className="flex-1 break-words">{t.message}</span>
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="rounded p-0.5 text-white/70 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
      ))}
    </div>
  );
}
