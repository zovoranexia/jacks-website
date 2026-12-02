import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ForgotForm } from "@/components/auth/auth-forms";
import { Container } from "@/components/ui";

const TITLE = { login: "signInTitle", register: "registerTitle", "forgot-password": "forgotTitle", "reset-password": "resetTitle" } as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: "auth" }))(TITLE["forgot-password"]), robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Container className="py-12">
      <Suspense>
        <ForgotForm />
      </Suspense>
    </Container>
  );
}
