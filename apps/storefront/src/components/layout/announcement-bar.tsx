import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "./language-switcher";

/** Full-width black bar: welcome message (CMS-managed, translated) + language switcher. */
export async function AnnouncementBar({ text, languages }: { text?: string; languages: { code: string; nativeName: string; englishName: string }[] }) {
  const t = await getTranslations("announcement");
  return (
    <div className="bg-ink text-white">
      <div className="container flex min-h-9 items-center justify-between gap-3 py-1.5">
        <span className="hidden w-24 shrink-0 md:block" aria-hidden />
        <p className="flex-1 text-center text-[10px] font-medium uppercase leading-snug tracking-[0.08em] sm:text-[11px] md:text-xs">{text || t("text")}</p>
        <LanguageSwitcher languages={languages} />
      </div>
    </div>
  );
}
