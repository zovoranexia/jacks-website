"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Link } from "@/i18n/navigation";
import { formatUsd } from "@/lib/format";
import { LOYALTY_INFO_URL } from "@/lib/links";
import { useRewards } from "@/lib/queries";
import { useAuthStore } from "@/lib/stores";
import { buttonClass } from "../ui";

/**
 * The dark loyalty card, drawn in CSS (no image asset needed).
 * With a mouse it tilts in 3D toward the cursor, straightens a little and catches a soft highlight; it settles back
 * when the pointer leaves. Touch, pen and "reduce motion" users get the static card. It is decorative (aria-hidden).
 */
export function RewardsCard({ number, name }: { number?: string; name?: string }) {
  const t = useTranslations("home.rewards");
  const card = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const pose = (rx: number, ry: number, gx: number, gy: number, active: boolean) => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = card.current;
      if (!el) return;
      el.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
      el.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
      el.style.setProperty("--rz", active ? "-3deg" : "-6deg");
      el.style.setProperty("--s", active ? "1.04" : "1");
      el.style.setProperty("--gx", `${gx.toFixed(1)}%`);
      el.style.setProperty("--gy", `${gy.toFixed(1)}%`);
      el.dataset.active = String(active);
    });
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    pose((0.5 - py) * 20, (px - 0.5) * 24, px * 100, py * 100, true);
  };
  const onLeave = () => pose(0, 0, 50, 50, false);

  return (
    <div className="mx-auto w-full max-w-[270px] [perspective:800px]" onPointerMove={onMove} onPointerLeave={onLeave}>
      <div
        ref={card}
        data-active="false"
        style={{ transform: "rotate(var(--rz,-6deg)) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg)) scale(var(--s,1))" }}
        className="group relative aspect-[1.586] w-full overflow-hidden rounded-2xl bg-gradient-to-br from-[#1b1b1b] to-black p-4 text-white shadow-xl ring-1 ring-white/10 transition-[transform,box-shadow] duration-200 ease-out will-change-transform data-[active=true]:shadow-2xl motion-reduce:transition-none"
        aria-hidden
      >
        <CardFace number={number} name={name} title={t("cardTitle")} member={t("cardMember")} />
        {/* soft highlight that follows the cursor */}
        <div
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-data-[active=true]:opacity-100"
          style={{ background: "radial-gradient(circle at var(--gx,50%) var(--gy,50%), rgba(255,255,255,0.28), transparent 55%)" }}
        />
      </div>
    </div>
  );
}

function CardFace({ number, name, title, member }: { number?: string; name?: string; title: string; member: string }) {
  return (
    <>
      <div className="absolute -right-8 -top-10 h-28 w-44 rotate-[28deg] bg-brand" />
      <div className="absolute inset-0 opacity-[0.12]" style={{ backgroundImage: "repeating-linear-gradient(45deg,#fff 0 1px,transparent 1px 9px)" }} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="" className="relative h-9 w-9 rounded" />
      <p className="relative mt-5 font-display text-xl font-extrabold uppercase leading-tight tracking-wide text-brand">{title}</p>
      <div className="absolute inset-x-4 bottom-3 flex items-end justify-between">
        <div className="text-[9px] uppercase leading-tight tracking-widest text-white/70">
          {member}
          <div className="mt-0.5 text-xs font-semibold normal-case tracking-wider text-white">{number ?? "JR-000000"}</div>
          {name && <div className="mt-0.5 text-[10px] normal-case text-white/70">{name}</div>}
        </div>
        <div className="grid h-9 w-9 grid-cols-4 gap-px rounded-sm bg-white p-1">
          {Array.from({ length: 16 }, (_, i) => (
            <span key={i} className={[0, 1, 3, 5, 6, 9, 12, 14, 15].includes(i) ? "bg-ink" : "bg-white"} />
          ))}
        </div>
      </div>
    </>
  );
}

export function RewardsPromo() {
  const t = useTranslations("home.rewards");
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const { data } = useRewards();
  const member = status === "authed" && user;

  return (
    <aside className="lg:border-l lg:border-neutral-200 lg:pl-8" aria-labelledby="rewards-promo-title">
      <h2 id="rewards-promo-title" className="section-title">{t("title")}</h2>
      <div className="my-6">
        <RewardsCard number={member ? data?.memberNumber : undefined} name={member ? `${user.firstName} ${user.lastName}` : undefined} />
      </div>
      <div className="text-center">
        {member && data ? (
          <>
            <p className="text-sm font-extrabold uppercase tracking-wide">{t("memberHeadline", { name: user.firstName })}</p>
            <p className="mx-auto mt-2 max-w-[260px] text-sm text-muted">{t("memberBody", { points: data.pointsBalance.toLocaleString("en-US"), value: formatUsd(data.redeemableValueUsd) })}</p>
            <Link href="/account/rewards" className={buttonClass("primary", "md", "mt-4")}>{t("viewRewards")}</Link>
          </>
        ) : (
          <>
            <p className="text-sm font-extrabold uppercase tracking-wide">{t("headline")}</p>
            <p className="mx-auto mt-2 max-w-[260px] text-sm text-muted">{t("body")}</p>
            <Link href="/register" className={buttonClass("primary", "md", "mt-4")}>{t("joinNow")}</Link>
          </>
        )}
        {/* the full programme terms, so people can read them before (or after) joining */}
        <a href={LOYALTY_INFO_URL} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-brand-ink hover:underline">
          {t("learnMore")}
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </a>
      </div>
    </aside>
  );
}
