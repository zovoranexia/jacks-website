import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { SafeImg } from "../safe-img";

interface Cat {
  id: string;
  slug: string;
  name: string;
  imageUrl: string | null;
}

/**
 * "Popular Categories": photo cards. The photo zooms slowly on hover, a dark gradient keeps the label readable on any
 * photo, and a green rule + "Shop now" arrow slide out on hover/focus (all motion is off for reduced-motion users).
 */
export async function CategoryGrid({ categories }: { categories: Cat[] }) {
  const t = await getTranslations("home");
  if (!categories.length) return null;
  return (
    <section aria-labelledby="popular-categories">
      <h2 id="popular-categories" className="section-title">{t("popularCategories")}</h2>
      <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {categories.slice(0, 4).map((c, i) => (
          <li key={c.id}>
            <Link
              href={`/c/${c.slug}`}
              className="group relative block aspect-[3/4] overflow-hidden rounded-2xl bg-neutral-200 shadow-sm ring-1 ring-black/5 transition-shadow duration-300 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transition-none"
            >
              <SafeImg
                src={c.imageUrl}
                alt=""
                eager={i < 2}
                className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              />
              {/* readable label on any photo: soft darkening at the bottom, a hint of it at the top for the corner chip */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent transition-opacity duration-300 group-hover:from-black/85" />
              <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-5">
                <span className="mb-2 block h-[3px] w-7 rounded-full bg-brand transition-all duration-300 group-hover:w-14 motion-reduce:transition-none" />
                <span className="block font-display text-sm font-bold uppercase leading-tight tracking-wide text-white sm:text-base">
                  {t.has(`categoryCards.${c.slug}`) ? t(`categoryCards.${c.slug}`) : c.name}
                </span>
                <span className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-white/80 transition-colors group-hover:text-brand sm:text-xs">
                  {t("hero.shopNow")}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" aria-hidden />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
