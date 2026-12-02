import { ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export async function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  const t = await getTranslations("a11y");
  return (
    <nav aria-label={t("breadcrumb")} className="mb-4">
      <ol className="flex flex-wrap items-center gap-1 text-xs text-muted">
        {items.map((it, i) => (
          <li key={`${it.label}-${i}`} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="h-3 w-3 rtl:rotate-180" aria-hidden />}
            {it.href ? (
              <Link href={it.href} className="hover:text-ink hover:underline">{it.label}</Link>
            ) : (
              <span aria-current="page" className="font-semibold text-ink">{it.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
