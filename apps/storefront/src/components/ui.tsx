import clsx from "clsx";
import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { formatUsd } from "@/lib/format";

export const cn = clsx;

// ------------------------------------------------------------------ buttons
const VARIANTS = {
  primary: "bg-brand text-ink hover:bg-brand-hover border border-transparent",
  dark: "bg-ink text-white hover:bg-black/80 border border-transparent",
  outline: "bg-white text-ink border border-brand hover:bg-brand-soft",
  ghost: "bg-transparent text-ink hover:bg-surface border border-transparent",
  danger: "bg-white text-red-700 border border-red-300 hover:bg-red-50",
} as const;
const SIZES = { sm: "h-9 px-3 text-xs", md: "h-11 px-5 text-sm", lg: "h-12 px-7 text-sm" } as const;

export function buttonClass(variant: keyof typeof VARIANTS = "primary", size: keyof typeof SIZES = "md", extra?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-md font-bold uppercase tracking-wide transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
    VARIANTS[variant],
    SIZES[size],
    extra,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  loading?: boolean;
}
export function Button({ variant = "primary", size = "md", loading, className, children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} className={buttonClass(variant, size, className)} {...rest}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ form controls
const CONTROL =
  "w-full rounded-md border border-neutral-300 bg-white px-3 text-sm text-ink placeholder:text-neutral-400 focus:border-ink focus:outline-none focus:ring-2 focus:ring-brand/60 disabled:bg-surface disabled:text-muted";

export function Input({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input className={cn(CONTROL, "h-11", invalid && "border-red-500", className)} aria-invalid={invalid || undefined} {...rest} />;
}
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(CONTROL, "h-11 pr-8", className)} {...rest}>
      {children}
    </select>
  );
}
export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(CONTROL, "py-2", className)} {...rest} />;
}

export function Field({ label, hint, error, optional, htmlFor, children, className }: { label: string; hint?: string; error?: string; optional?: string; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="flex items-baseline justify-between text-sm font-semibold text-ink">
        <span>{label}</span>
        {optional && <span className="text-xs font-normal text-muted">{optional}</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ display
export function Alert({ kind = "info", children, className }: { kind?: "info" | "error" | "success" | "warning"; children: ReactNode; className?: string }) {
  const styles = {
    info: "border-sky-200 bg-sky-50 text-sky-900",
    error: "border-red-200 bg-red-50 text-red-900",
    success: "border-brand bg-brand-soft text-ink",
    warning: "border-amber-300 bg-amber-50 text-amber-900",
  }[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={cn("rounded-md border px-4 py-3 text-sm", styles, className)}>
      {children}
    </div>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "green" | "red" | "amber" | "dark" | "blue"; className?: string }) {
  const tones = {
    neutral: "bg-surface text-ink",
    green: "bg-brand-soft text-brand-ink",
    red: "bg-red-100 text-red-800",
    amber: "bg-amber-100 text-amber-900",
    blue: "bg-sky-100 text-sky-900",
    dark: "bg-ink text-white",
  }[tone];
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", tones, className)}>{children}</span>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-5 w-5 animate-spin text-brand-ink", className)} aria-hidden />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-neutral-200/70", className)} aria-hidden />;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border border-neutral-200 bg-white p-5 shadow-sm", className)}>{children}</div>;
}

export function PageTitle({ children, sub, className }: { children: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-6", className)}>
      <h1 className="font-display text-2xl font-bold uppercase tracking-tight md:text-3xl">{children}</h1>
      {sub && <p className="mt-2 max-w-2xl text-sm text-muted">{sub}</p>}
    </div>
  );
}

/** Price with optional strike-through "was" price. Always USD. */
export function Price({ amount, compareAt, className, size = "md" }: { amount: string; compareAt?: string | null; className?: string; size?: "sm" | "md" | "lg" }) {
  const s = { sm: "text-sm", md: "text-base", lg: "text-2xl" }[size];
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}>
      <span className={cn("font-bold tabular-nums", s, compareAt && "text-red-700")}>{formatUsd(amount)}</span>
      {compareAt && <span className="text-sm text-muted tabular-nums line-through">{formatUsd(compareAt)}</span>}
    </span>
  );
}

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("container", className)}>{children}</div>;
}
