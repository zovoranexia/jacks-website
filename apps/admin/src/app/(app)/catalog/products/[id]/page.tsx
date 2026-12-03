"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ProductForm } from "@/components/catalog/product-form";
import { useProduct } from "@/components/catalog/hooks";
import { QueryError } from "@/components/catalog/query-error";
import { Button } from "@/components/ui/button";
import { Card, PageHeader, Skeleton } from "@/components/ui/data";

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const q = useProduct(id);

  if (q.isPending)
    return (
      <>
        <PageHeader title="Loading product…" />
        <div className="space-y-4"><Skeleton className="h-64" /><Skeleton className="h-96" /><Skeleton className="h-64" /></div>
      </>
    );
  if (q.isError)
    return (
      <>
        <PageHeader title="Product" actions={<Button variant="outline" asChild><Link href="/catalog/products">All products</Link></Button>} />
        <Card><QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn't load this product" /></Card>
      </>
    );
  // keyed by id so navigating between products always starts from fresh form state
  return <ProductForm key={q.data.id} product={q.data} />;
}
