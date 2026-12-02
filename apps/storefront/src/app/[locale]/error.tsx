"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button, Container, buttonClass } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("errors");
  const tc = useTranslations("common");
  return (
    <Container className="flex flex-col items-center py-24 text-center">
      <h1 className="font-display text-2xl font-bold uppercase">{t("errorTitle")}</h1>
      <p className="mt-2 max-w-md text-sm text-muted">{t("apiDown")}</p>
      <div className="mt-8 flex gap-3">
        <Button size="lg" onClick={reset}>{tc("retry")}</Button>
        <Link href="/" className={buttonClass("outline", "lg")}>{t("backHome")}</Link>
      </div>
    </Container>
  );
}
