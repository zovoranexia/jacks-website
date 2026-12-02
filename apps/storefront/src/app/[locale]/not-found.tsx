import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Container, buttonClass } from "@/components/ui";

export default async function NotFound() {
  const t = await getTranslations("errors");
  return (
    <Container className="flex flex-col items-center py-24 text-center">
      <p className="font-display text-7xl font-extrabold text-brand">404</p>
      <h1 className="mt-4 font-display text-2xl font-bold uppercase">{t("notFoundTitle")}</h1>
      <p className="mt-2 max-w-md text-sm text-muted">{t("notFoundBody")}</p>
      <Link href="/" className={buttonClass("primary", "lg", "mt-8")}>{t("backHome")}</Link>
    </Container>
  );
}
