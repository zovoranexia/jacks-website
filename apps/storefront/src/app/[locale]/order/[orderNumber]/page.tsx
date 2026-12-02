import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { OrderView } from "@/components/order/order-view";
import { Container } from "@/components/ui";

export async function generateMetadata({ params }: { params: Promise<{ locale: string; orderNumber: string }> }): Promise<Metadata> {
  const { locale, orderNumber } = await params;
  return { title: (await getTranslations({ locale, namespace: "order" }))("title", { number: orderNumber }), robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ locale: string; orderNumber: string }> }) {
  const { locale, orderNumber } = await params;
  setRequestLocale(locale);
  return (
    <Container className="py-8">
      <Suspense>
        <OrderView orderNumber={decodeURIComponent(orderNumber).toUpperCase()} />
      </Suspense>
    </Container>
  );
}
