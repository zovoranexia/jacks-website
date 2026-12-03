"use client";

import { Clock, LogOut, Menu, ShieldAlert, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { logout } from "@/lib/client-api";
import { canSee, visibleNav } from "@/lib/nav";
import { useAuth } from "@/lib/stores";
import { diliTime, titleCase } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChangePasswordButton } from "./change-password";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/data";

function DiliClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex" title="Business time (Asia/Dili, UTC+9)">
      <Clock className="h-3.5 w-3.5" aria-hidden /> {now ? diliTime(now) : "…"} <span className="font-semibold">Dili</span>
    </span>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const role = useAuth((s) => s.user!.role);
  const pathname = usePathname();
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
  return (
    <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {visibleNav(role).map((section) => (
        <div key={section.title}>
          <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-widest text-white/45">{section.title}</p>
          <ul className="space-y-0.5">
            {section.items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} onClick={onNavigate} aria-current={active(href) ? "page" : undefined}
                  className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors", active(href) ? "bg-brand text-ink" : "text-white/75 hover:bg-white/10 hover:text-white")}>
                  <Icon className="h-4 w-4 shrink-0" aria-hidden /> {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3 px-4 py-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="" className="h-10 w-10 rounded-md" />
      <span className="leading-tight"><span className="block text-sm font-bold text-white">Jack&apos;s</span><span className="block text-[11px] uppercase tracking-widest text-brand">Backoffice</span></span>
    </Link>
  );
}

/** Signed-in frame: sidebar (role-filtered), top bar, per-route access check. */
export function Shell({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => { if (status === "guest") router.replace(`/login?next=${encodeURIComponent(pathname)}`); }, [status, pathname, router]);
  useEffect(() => setOpen(false), [pathname]);

  if (status !== "authed" || !user)
    return <div className="grid min-h-screen place-items-center p-8"><div className="w-full max-w-sm space-y-3"><Skeleton className="h-8" /><Skeleton className="h-40" /></div></div>;

  const allowed = canSee(user.role, pathname);
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[250px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col bg-ink lg:flex"><Brand /><Sidebar /></aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} aria-label="Close menu" tabIndex={-1} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-ink">
            <div className="flex items-center justify-between pr-3"><Brand /><button onClick={() => setOpen(false)} aria-label="Close menu" className="rounded p-1.5 text-white"><X className="h-5 w-5" /></button></div>
            <Sidebar onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background px-4">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu /></Button>
          <div className="flex-1" />
          <DiliClock />
          <div className="flex items-center gap-3 border-l pl-3">
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-semibold">{user.firstName} {user.lastName}</p>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{titleCase(user.role)}</p>
            </div>
            <ChangePasswordButton />
            <Button variant="outline" size="sm" onClick={async () => { await logout(); router.replace("/login"); }}><LogOut /> <span className="hidden sm:inline">Sign out</span></Button>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {allowed ? children : (
            <div className="mx-auto mt-16 max-w-md space-y-3 text-center">
              <ShieldAlert className="mx-auto h-10 w-10 text-destructive" aria-hidden />
              <h1 className="text-xl font-bold">You don&apos;t have access to this page</h1>
              <p className="text-sm text-muted-foreground">Your role ({titleCase(user.role)}) can&apos;t open this section. Ask a Super Admin if you need it.</p>
              <Button asChild><Link href="/">Back to dashboard</Link></Button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
