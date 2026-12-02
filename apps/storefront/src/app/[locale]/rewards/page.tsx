import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Gift, ShoppingBag, TrendingUp } from "lucide-react";
import { RewardsCta } from "@/components/home/rewards-cta";
import { RewardsCard } from "@/components/home/rewards-promo";
import { Container } from "@/components/ui";
import { apiGetOr, getTiers } from "@/lib/server-api";
import type { AppConfig, RewardTierInfo } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: "rewards" }))("title") };
}

const TIER_BORDER = ["#d4d4d4", "#C0C0C0", "#C9A227"];

export default async function RewardsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("rewards");
  const [tiers, config] = await Promise.all([
    getTiers(locale).catch(() => [] as RewardTierInfo[]),
    apiGetOr<AppConfig | null>("/config", locale, null, 60),
  ]);
  const rules = config?.rewards ?? { pointsPerUsd: 1, pointsPerUsdRedeemed: 100, minRedeemPoints: 500 };

  const how = [
    { icon: ShoppingBag, title: t("earnTitle"), body: t("earnBody", { rate: rules.pointsPerUsd }) },
    { icon: Gift, title: t("redeemTitle"), body: t("redeemBody", { points: rules.pointsPerUsdRedeemed, min: rules.minRedeemPoints }) },
    { icon: TrendingUp, title: t("levelTitle"), body: t("levelBody") },
  ];
  return (
    <>
      <section className="bg-ink text-white">
        <Container className="grid items-center gap-10 py-12 md:grid-cols-2 md:py-16">
          <div className="space-y-5">
            <p className="text-xs font-bold uppercase tracking-widest text-brand">{t("title")}</p>
            <h1 className="font-display text-3xl font-extrabold uppercase leading-tight md:text-5xl">{t("heroTitle")}</h1>
            <p className="max-w-md text-white/80">{t("heroBody")}</p>
            <RewardsCta />
          </div>
          <div className="px-6 md:px-10">
            <RewardsCard />
          </div>
        </Container>
      </section>

      <Container className="py-14">
        <h2 className="section-title mb-6">{t("how")}</h2>
        <ul className="grid gap-5 md:grid-cols-3">
          {how.map(({ icon: Icon, title, body }) => (
            <li key={title} className="rounded-xl border border-neutral-200 p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold uppercase">{title}</h3>
              <p className="mt-1 text-sm text-muted">{body}</p>
            </li>
          ))}
        </ul>

        {tiers.length > 0 && (
          <>
            <h2 className="section-title mb-6 mt-14">{t("tiers")}</h2>
            <ul className="grid gap-5 md:grid-cols-3">
              {tiers.map((tier, i) => (
                <li key={tier.code} className="rounded-xl border-2 p-6" style={{ borderColor: TIER_BORDER[i] ?? TIER_BORDER[0] }}>
                  <h3 className="font-display text-xl font-extrabold uppercase">{tier.name}</h3>
                  <p className="mt-1 text-sm font-semibold text-brand-ink">{t("tierMultiplier", { multiplier: tier.earnMultiplier })}</p>
                  <p className="mt-3 text-sm text-muted">{tier.description}</p>
                  <p className="mt-4 text-xs font-bold uppercase tracking-wide">{t("tierPoints", { points: tier.minLifetimePoints.toLocaleString("en-US") })}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Container>
    </>
  );
}
