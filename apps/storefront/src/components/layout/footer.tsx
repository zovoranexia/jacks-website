import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { CategoryNode, StoreLocation } from "@/lib/types";

export async function Footer({ categories, store }: { categories: CategoryNode[]; store: StoreLocation | null }) {
  const t = await getTranslations("footer");
  const nav = await getTranslations("nav");
  const open = store?.hours.find((h) => !h.isClosed && h.opensAt && h.closesAt);
  const heading = "text-xs font-bold uppercase tracking-widest text-brand";
  const link = "text-sm text-white/75 hover:text-white";
  return (
    <footer className="mt-16 bg-ink text-white">
      <div className="container grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Jack's of Timor-Leste" className="h-20 w-20 rounded-md" />
          <p className="max-w-xs text-sm text-white/75">{t("tagline")}</p>
          <p className="text-sm text-white/75">{store?.addressLine ?? t("address")}</p>
          {open && <p className="text-sm text-white/75">{t("hours", { opens: open.opensAt!, closes: open.closesAt! })}</p>}
        </div>

        <div>
          <h2 className={heading}>{t("shop")}</h2>
          <ul className="mt-4 space-y-2.5">
            {categories.map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.slug}`} className={link}>
                  {nav.has(`categories.${c.slug}`) ? nav(`categories.${c.slug}`) : c.name}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/shop" className={link}>{nav("shopAll")}</Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className={heading}>{t("help")}</h2>
          <ul className="mt-4 space-y-2.5">
            <li><Link href="/store-locator" className={link}>{nav("storeLocator")}</Link></li>
            <li><Link href="/track-order" className={link}>{nav("trackOrder")}</Link></li>
            <li><Link href="/rewards" className={link}>{nav("rewards")}</Link></li>
            <li><Link href="/page/delivery-info" className={link}>{t("deliveryInfo")}</Link></li>
            <li><Link href="/page/terms" className={link}>{t("terms")}</Link></li>
            <li><Link href="/page/privacy" className={link}>{t("privacy")}</Link></li>
          </ul>
        </div>

        <div>
          <h2 className={heading}>{t("paymentsTitle")}</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {[t("bank"), t("mosan"), t("tpay")].map((p) => (
              <li key={p} className="rounded-md border border-white/20 px-3 py-1.5 text-xs font-semibold text-white/90">{p}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container flex flex-col gap-1 py-4 text-xs text-white/60 md:flex-row md:justify-between">
          <p>{t("copyright", { year: new Date().getUTCFullYear() })}</p>
          <p>{t("currencyNote")}</p>
        </div>
      </div>
    </footer>
  );
}
