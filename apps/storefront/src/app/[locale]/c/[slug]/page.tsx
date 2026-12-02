import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CatalogView } from "@/components/catalog/catalog-view";
import { apiGetOr } from "@/lib/server-api";
import type { CategoryNode } from "@/lib/types";

type Params = Promise<{ locale: string; slug: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const [cats, nav] = await Promise.all([apiGetOr<CategoryNode[]>("/categories", locale, [], 60), getTranslations({ locale, namespace: "nav" })]);
  const c = cats.find((x) => x.slug === slug);
  if (!c) return {};
  return { title: nav.has(`categories.${slug}`) ? nav(`categories.${slug}`) : c.name, description: c.description ?? undefined };
}

export default async function CategoryPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const view = await CatalogView({ locale, slug, searchParams: await searchParams, basePath: `/c/${slug}` });
  if (!view) notFound();
  return view;
}
