import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CmsBody } from "@/components/cms-body";
import { RewardsCta } from "@/components/home/rewards-cta";
import { RewardsCard } from "@/components/home/rewards-promo";
import { Container } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { getPage, ServerApiError } from "@/lib/server-api";

/**
 * The Rewards Club terms, at the same address the old site used (/loyalty/) so existing links keep working.
 * The text itself is the CMS page "loyalty" — the client edits it in Backoffice → Pages.
 */
async function load(locale: string) {
  try {
    return await getPage("loyalty", locale);
  } catch (e) {
    if (e instanceof ServerApiError && e.status === 404) return null;
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const p = await load(locale).catch(() => null);
  return p ? { title: p.title, description: p.seoDescription ?? undefined } : {};
}

export default async function LoyaltyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [page, t, tp, common, nav] = await Promise.all([
    load(locale), getTranslations("rewards"), getTranslations("home.rewards"), getTranslations("common"), getTranslations("nav"),
  ]);
  if (!page) notFound();

  return (
    <Container className="max-w-4xl py-8 md:py-10">
      <Breadcrumbs items={[{ label: common("home"), href: "/" }, { label: t("title"), href: "/rewards" }, { label: page.title }]} />

      <header className="grid items-center gap-8 border-b border-neutral-200 pb-10 md:grid-cols-[1fr_17rem]">
        <div className="space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-ink">{t("title")}</p>
          <h1 className="font-display text-3xl font-extrabold uppercase leading-tight tracking-tight md:text-4xl">{page.title}</h1>
          <p className="max-w-md text-muted">{t("heroBody")}</p>
        </div>
        <div className="px-4 md:px-0"><RewardsCard /></div>
      </header>

      <div className="mt-10 max-w-3xl">
        <CmsBody text={page.body} justify tiles />
      </div>

      <aside className="mt-14 rounded-2xl bg-ink p-8 text-white md:p-10" aria-labelledby="loyalty-join">
        <h2 id="loyalty-join" className="font-display text-xl font-extrabold uppercase md:text-2xl">{tp("headline")}</h2>
        <p className="mt-2 max-w-xl text-white/80">{tp("body")}</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4">
          <RewardsCta />
          <Link href="/store-locator" className="text-sm font-semibold underline underline-offset-2">{nav("storeLocator")}</Link>
        </div>
      </aside>
    </Container>
  );
}
