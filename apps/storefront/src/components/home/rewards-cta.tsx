"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useAuthStore } from "@/lib/stores";
import { buttonClass } from "../ui";

/** Join / sign-in / "my rewards" button that adapts to the visitor's session. */
export function RewardsCta({ className }: { className?: string }) {
  const t = useTranslations("rewards");
  const tp = useTranslations("home.rewards");
  const status = useAuthStore((s) => s.status);
  if (status === "authed")
    return <Link href="/account/rewards" className={buttonClass("primary", "lg", className)}>{tp("viewRewards")}</Link>;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <Link href="/register" className={buttonClass("primary", "lg", className)}>{t("join")}</Link>
      <Link href="/login?next=/account/rewards" className="text-sm font-semibold underline underline-offset-2">{t("signIn")}</Link>
    </div>
  );
}
