import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Clock, Mail, MapPin, Phone, Store } from "lucide-react";
import { diliParts } from "@jackstl/shared";
import { Badge, Card, Container, PageTitle, buttonClass, cn } from "@/components/ui";
import { getStores } from "@/lib/server-api";
import type { StoreLocation } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: "store" }))("title") };
}

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;

export default async function StorePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("store");
  const stores = await getStores(locale).catch(() => [] as StoreLocation[]);
  const today = diliParts(new Date()).dayOfWeek; // "today" is always Dili's today, wherever the visitor is

  return (
    <Container className="py-8">
      <PageTitle sub={t("intro")}>{t("title")}</PageTitle>
      <div className="space-y-6">
        {stores.map((s) => (
          <Card key={s.id} className="grid gap-8 p-6 md:grid-cols-2">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-xl font-bold">{s.name}</h2>
                {s.hours.length > 0 && <Badge tone={s.isOpenNow ? "green" : "red"}>{s.isOpenNow ? t("openNow") : t("closedNow")}</Badge>}
              </div>
              {s.description && <p className="text-sm text-muted">{s.description}</p>}
              <ul className="space-y-2.5 text-sm">
                <li className="flex gap-2.5"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>{s.addressLine}</span></li>
                {s.phone && <li className="flex gap-2.5"><Phone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><a href={`tel:${s.phone}`} className="hover:underline">{s.phone}</a></li>}
                {s.email && <li className="flex gap-2.5"><Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><a href={`mailto:${s.email}`} className="hover:underline">{s.email}</a></li>}
              </ul>
              {s.mapUrl && <a href={s.mapUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "md")}>{t("directions")}</a>}
              {s.isPickupPoint && (
                <div className="rounded-lg bg-brand-soft p-4">
                  <p className="flex items-center gap-2 text-sm font-bold"><Store className="h-4 w-4" aria-hidden /> {t("pickupTitle")}</p>
                  <p className="mt-1 text-sm">{s.pickupNotes ?? t("pickupBody")}</p>
                </div>
              )}
            </div>
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-widest"><Clock className="h-4 w-4" aria-hidden /> {t("hours")}</h3>
              {s.hours.length === 0 ? (
                <p className="rounded-lg bg-surface p-4 text-sm text-muted">{t("hoursTbc")}</p>
              ) : (
                <table className="w-full text-sm">
                  <tbody>
                    {MONDAY_FIRST.map((d) => {
                      const h = s.hours.find((x) => x.dayOfWeek === d);
                      const isToday = d === today;
                      return (
                        <tr key={d} className={cn("border-b last:border-0", isToday && "bg-brand-soft/70 font-bold")}>
                          <th scope="row" className="py-2.5 pl-2 text-left font-[inherit]">
                            {t(`days.${d}`)}
                            {isToday && <span className="ml-2 text-xs font-semibold text-brand-ink">· {t("today")}</span>}
                          </th>
                          <td className="py-2.5 pr-2 text-right tabular-nums">{!h || h.isClosed ? t("closed") : `${h.opensAt} – ${h.closesAt}`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {s.hours.length > 0 && <p className="mt-3 text-xs text-muted">{t("timeNote")}</p>}
            </div>
          </Card>
        ))}
      </div>
    </Container>
  );
}
