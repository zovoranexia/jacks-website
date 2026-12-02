import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { Container, PageTitle } from "@/components/ui";
import { getPage, ServerApiError } from "@/lib/server-api";

async function load(slug: string, locale: string) {
  try {
    return await getPage(slug, locale);
  } catch (e) {
    if (e instanceof ServerApiError && e.status === 404) return null;
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await load(slug, locale).catch(() => null);
  return p ? { title: p.title, description: p.seoDescription ?? undefined } : {};
}

export default async function CmsPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const p = await load(slug, locale);
  if (!p) notFound();
  // CMS bodies are rendered as plain text (never injected as HTML) so an editor can't introduce script.
  return (
    <Container className="max-w-3xl py-10">
      <PageTitle>{p.title}</PageTitle>
      <div className="space-y-4 whitespace-pre-line text-sm leading-relaxed text-ink/90">{p.body}</div>
    </Container>
  );
}
