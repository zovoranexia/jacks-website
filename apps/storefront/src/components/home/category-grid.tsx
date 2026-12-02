import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { SafeImg } from "../safe-img";

interface Cat {
  id: string;
  slug: string;
  name: string;
  imageUrl: string | null;
}

/** "Popular Categories": image cards with the label overlaid at the bottom. */
export async function CategoryGrid({ categories }: { categories: Cat[] }) {
  const t = await getTranslations("home");
  if (!categories.length) return null;
  return (
    <section aria-labelledby="popular-categories">
      <h2 id="popular-categories" className="section-title">{t("popularCategories")}</h2>
      <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {categories.slice(0, 4).map((c, i) => (
          <li key={c.id}>
            <Link href={`/c/${c.slug}`} className="group relative block aspect-[3/4] overflow-hidden rounded-lg bg-surface">
              <SafeImg src={c.imageUrl} alt="" eager={i < 2} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
              <span className="absolute inset-x-2 bottom-4 text-center font-display text-sm font-bold uppercase leading-tight tracking-wide text-white sm:text-[15px]">
                {t.has(`categoryCards.${c.slug}`) ? t(`categoryCards.${c.slug}`) : c.name}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
