"use client";

import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useToasts } from "@/lib/stores";

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  const t = useTranslations("common");
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.map((x) => (
        <div
          key={x.id}
          role={x.kind === "error" ? "alert" : "status"}
          className="pointer-events-auto flex w-full max-w-md animate-fadeIn items-start gap-3 rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-card"
        >
          {x.kind === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" /> : x.kind === "error" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />}
          <span className="flex-1">{x.message}</span>
          <button onClick={() => dismiss(x.id)} aria-label={t("dismiss")} className="rounded p-0.5 text-white/70 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
