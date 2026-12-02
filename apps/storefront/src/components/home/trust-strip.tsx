import { Headset, Store, Truck } from "lucide-react";
import { getTranslations } from "next-intl/server";

export async function TrustStrip() {
  const t = await getTranslations("home.trust");
  const items = [
    { icon: Store, label: t("pickup") },
    { icon: Truck, label: t("delivery") },
    { icon: Headset, label: t("support") },
  ];
  return (
    <section className="mt-12 border-y border-neutral-200 bg-surface" aria-label="Jack's">
      <ul className="container grid grid-cols-1 gap-4 py-5 sm:grid-cols-3">
        {items.map(({ icon: Icon, label }) => (
          <li key={label} className="flex items-center justify-center gap-3 text-xs font-bold uppercase tracking-wider sm:text-[13px]">
            <Icon className="h-6 w-6 shrink-0" strokeWidth={1.6} aria-hidden />
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
