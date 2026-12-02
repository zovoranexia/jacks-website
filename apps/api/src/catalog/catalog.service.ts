import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@jackstl/database";
import { PrismaService } from "../common/prisma/prisma.module";
import { RedisService } from "../common/redis/redis.module";
import { money, pageArgs, pageMeta, pickTranslation } from "../common/helpers";
import { PricingService } from "../pricing/pricing.module";
import type { ProductListQuery } from "./catalog.dto";

const LIST_TTL = 30; // seconds — listing cache (stock flag may lag by this much)
const TREE_TTL = 300;

type CatNode = { id: string; slug: string; name: string; description: string | null; imageUrl: string | null; isFeatured: boolean; productCount?: number; children: CatNode[] };

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly pricing: PricingService,
  ) {}

  /** Call after any admin change to categories/products so storefront caches refresh immediately. */
  async invalidate() {
    await this.redis.delByPrefix("catalog:");
  }

  // ------------------------------------------------------------------ categories
  private async allCategories() {
    return this.redis.remember("catalog:categories:raw", TREE_TTL, () =>
      this.prisma.category.findMany({
        where: { isActive: true, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
        include: { translations: true },
      }),
    );
  }

  async categoryTree(locale: string): Promise<CatNode[]> {
    const rows = await this.allCategories();
    const nodes = new Map<string, CatNode & { parentId: string | null }>();
    for (const c of rows) {
      const t = pickTranslation(c.translations, locale);
      nodes.set(c.id, { id: c.id, slug: c.slug, name: t?.name ?? c.slug, description: t?.description ?? null, imageUrl: c.imageUrl, isFeatured: c.isFeatured, parentId: c.parentId, children: [] });
    }
    const roots: CatNode[] = [];
    for (const n of nodes.values()) {
      const parent = n.parentId ? nodes.get(n.parentId) : undefined;
      (parent ? parent.children : roots).push(n);
    }
    return roots;
  }

  async featuredCategories(locale: string) {
    const rows = (await this.allCategories()).filter((c) => c.isFeatured).sort((a, b) => a.featuredSortOrder - b.featuredSortOrder);
    return rows.map((c) => ({ id: c.id, slug: c.slug, name: pickTranslation(c.translations, locale)?.name ?? c.slug, imageUrl: c.imageUrl }));
  }

  /** Category id + all descendants (so "Women" includes "Women › Dresses"). */
  private async categoryScope(slug: string): Promise<string[]> {
    const rows = await this.allCategories();
    const root = rows.find((c) => c.slug === slug);
    if (!root) throw new NotFoundException("Category not found");
    const ids = [root.id];
    for (let i = 0; i < ids.length; i++) for (const c of rows) if (c.parentId === ids[i]) ids.push(c.id);
    return ids;
  }

  // ------------------------------------------------------------------ brands & attributes
  async brands(locale: string) {
    const rows = await this.prisma.brand.findMany({
      where: { isActive: true, deletedAt: null }, orderBy: { name: "asc" },
      include: { translations: true, _count: { select: { products: { where: { status: "ACTIVE", deletedAt: null } } } } },
    });
    return rows.filter((b) => b._count.products > 0).map((b) => ({
      id: b.id, slug: b.slug, name: b.name, logoUrl: b.logoUrl,
      description: pickTranslation(b.translations, locale)?.description ?? null, productCount: b._count.products,
    }));
  }

  async attributes(locale: string) {
    const attrs = await this.prisma.attribute.findMany({
      orderBy: { sortOrder: "asc" },
      include: { translations: true, values: { orderBy: { sortOrder: "asc" }, include: { translations: true } } },
    });
    return attrs.map((a) => ({
      code: a.code, type: a.type, name: pickTranslation(a.translations, locale)?.name ?? a.code,
      values: a.values.map((v) => ({ code: v.code, hex: v.hex, label: pickTranslation(v.translations, locale)?.label ?? v.code })),
    }));
  }

  /** Facets for the filter sidebar of a category (or the whole store). */
  async filters(locale: string, categorySlug?: string) {
    const categoryIds = categorySlug ? await this.categoryScope(categorySlug) : undefined;
    const productWhere: Prisma.ProductWhereInput = {
      status: "ACTIVE", deletedAt: null,
      ...(categoryIds ? { categories: { some: { categoryId: { in: categoryIds } } } } : {}),
    };
    const [brandGroups, agg, values] = await Promise.all([
      this.prisma.product.groupBy({ by: ["brandId"], where: { ...productWhere, brandId: { not: null } }, _count: { _all: true } }),
      this.prisma.product.aggregate({ where: productWhere, _min: { minPrice: true }, _max: { maxPrice: true } }),
      this.prisma.attributeValue.findMany({
        where: { variantLinks: { some: { variant: { isActive: true, deletedAt: null, product: productWhere } } } },
        include: { attribute: true, translations: true }, orderBy: [{ attribute: { sortOrder: "asc" } }, { sortOrder: "asc" }],
      }),
    ]);
    const brands = await this.prisma.brand.findMany({ where: { id: { in: brandGroups.map((g) => g.brandId!) }, isActive: true } });
    const counts = new Map(brandGroups.map((g) => [g.brandId, g._count._all]));
    const facet = (attr: string) =>
      values.filter((v) => v.attribute.code === attr).map((v) => ({ code: v.code, hex: v.hex, label: pickTranslation(v.translations, locale)?.label ?? v.code }));
    return {
      brands: brands.map((b) => ({ slug: b.slug, name: b.name, count: counts.get(b.id) ?? 0 })).sort((a, b) => a.name.localeCompare(b.name)),
      sizes: facet("size"),
      colors: facet("color"),
      priceRange: { min: money(agg._min.minPrice ?? 0), max: money(agg._max.maxPrice ?? 0) },
    };
  }

  // ------------------------------------------------------------------ product listing
  async list(q: ProductListQuery, locale: string) {
    const cacheKey = `catalog:list:${locale}:${JSON.stringify(q)}`;
    return this.redis.remember(cacheKey, LIST_TTL, () => this.listUncached(q, locale));
  }

  private async listUncached(q: ProductListQuery, locale: string) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const and: Prisma.ProductWhereInput[] = [{ status: "ACTIVE" }, { deletedAt: null }];
    const activeVariant = { isActive: true, deletedAt: null };

    if (q.category) and.push({ categories: { some: { categoryId: { in: await this.categoryScope(q.category) } } } });
    if (q.brand?.length) and.push({ brand: { slug: { in: q.brand } } });
    if (q.featured) and.push({ isFeatured: true });
    if (q.minPrice !== undefined) and.push({ maxPrice: { gte: q.minPrice } });
    if (q.maxPrice !== undefined) and.push({ minPrice: { lte: q.maxPrice } });
    if (q.size?.length)
      and.push({ variants: { some: { ...activeVariant, attributeValues: { some: { attribute: { code: "size" }, attributeValue: { code: { in: q.size } } } } } } });
    if (q.color?.length)
      and.push({ variants: { some: { ...activeVariant, attributeValues: { some: { attribute: { code: "color" }, attributeValue: { code: { in: q.color } } } } } } });
    if (q.inStock) and.push({ variants: { some: { ...activeVariant, OR: [{ trackInventory: false }, { allowBackorder: true }, { stockOnHand: { gt: 0 } }] } } });
    if (q.q?.trim()) {
      const term = q.q.trim();
      and.push({
        OR: [
          { translations: { some: { OR: [{ title: { contains: term, mode: "insensitive" } }, { shortDescription: { contains: term, mode: "insensitive" } }] } } },
          { brand: { name: { contains: term, mode: "insensitive" } } },
          { styleCode: { equals: term, mode: "insensitive" } },
          { variants: { some: { sku: { equals: term, mode: "insensitive" } } } },
        ],
      });
    }
    const where: Prisma.ProductWhereInput = { AND: and };
    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      q.sort === "price_asc" ? [{ minPrice: "asc" }, { id: "asc" }]
      : q.sort === "price_desc" ? [{ minPrice: "desc" }, { id: "asc" }]
      : q.sort === "featured" ? [{ isFeatured: "desc" }, { publishedAt: "desc" }, { id: "asc" }]
      : [{ publishedAt: "desc" }, { id: "asc" }];

    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where, orderBy, skip, take,
        include: {
          translations: true,
          brand: { select: { slug: true, name: true } },
          images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 2 },
          variants: {
            where: activeVariant, orderBy: { price: "asc" },
            include: { attributeValues: { where: { attribute: { code: "color" } }, include: { attributeValue: { include: { translations: true } } } } },
          },
        },
      }),
    ]);

    const items = rows.map((p) => {
      const tr = pickTranslation(p.translations, locale);
      const cheapest = p.variants[0];
      const colors = new Map<string, { code: string; hex: string | null; label: string }>();
      for (const v of p.variants) for (const av of v.attributeValues)
        colors.set(av.attributeValue.code, { code: av.attributeValue.code, hex: av.attributeValue.hex, label: pickTranslation(av.attributeValue.translations, locale)?.label ?? av.attributeValue.code });
      return {
        id: p.id, slug: p.slug, title: tr?.title ?? p.slug, shortDescription: tr?.shortDescription ?? null,
        brand: p.brand, minPrice: money(p.minPrice), maxPrice: money(p.maxPrice),
        compareAtPrice: cheapest?.compareAtPrice && cheapest.compareAtPrice.greaterThan(cheapest.price) ? money(cheapest.compareAtPrice) : null,
        image: p.images[0]?.url ?? null, hoverImage: p.images[1]?.url ?? null,
        colors: [...colors.values()], isFeatured: p.isFeatured,
        inStock: p.variants.some((v) => !v.trackInventory || v.allowBackorder || v.stockOnHand - v.stockReserved > 0),
      };
    });
    return { items, meta: pageMeta(total, page, pageSize) };
  }

  // ------------------------------------------------------------------ product detail
  async detail(slug: string, locale: string) {
    const p = await this.prisma.product.findFirst({
      where: { slug, status: "ACTIVE", deletedAt: null },
      include: {
        translations: true, brand: { select: { slug: true, name: true, logoUrl: true } },
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
        categories: { include: { category: { include: { translations: true } } } },
        variants: {
          where: { isActive: true, deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { price: "asc" }],
          include: { attributeValues: { include: { attribute: { include: { translations: true } }, attributeValue: { include: { translations: true } } } } },
        },
      },
    });
    if (!p) throw new NotFoundException("Product not found");
    const tr = pickTranslation(p.translations, locale);
    const flash = await this.pricing.activeFlashItems(this.prisma, p.variants.map((v) => v.id), new Date());

    const options = new Map<string, { code: string; name: string; type: string; values: Map<string, { code: string; label: string; hex: string | null }> }>();
    const variants = p.variants.map((v) => {
      const attrs: Record<string, { code: string; label: string; hex: string | null }> = {};
      for (const av of v.attributeValues.sort((a, b) => a.attribute.sortOrder - b.attribute.sortOrder)) {
        const value = { code: av.attributeValue.code, label: pickTranslation(av.attributeValue.translations, locale)?.label ?? av.attributeValue.code, hex: av.attributeValue.hex };
        attrs[av.attribute.code] = value;
        const opt = options.get(av.attribute.code) ?? { code: av.attribute.code, type: av.attribute.type, name: pickTranslation(av.attribute.translations, locale)?.name ?? av.attribute.code, values: new Map() };
        opt.values.set(value.code, value);
        options.set(av.attribute.code, opt);
      }
      const best = (flash.get(v.id) ?? []).filter((f) => (f.remaining === null || f.remaining > 0) && f.salePrice.lessThan(v.price)).sort((a, b) => a.salePrice.comparedTo(b.salePrice))[0];
      const available = v.trackInventory ? Math.max(0, v.stockOnHand - v.stockReserved) : 9999;
      return {
        id: v.id, sku: v.sku, attributes: attrs,
        price: money(v.price), compareAtPrice: v.compareAtPrice && v.compareAtPrice.greaterThan(v.price) ? money(v.compareAtPrice) : null,
        effectivePrice: money(best ? best.salePrice : v.price),
        flashSale: best ? { endsAt: best.endsAt, salePrice: money(best.salePrice) } : null,
        available: Math.min(available, 99), inStock: !v.trackInventory || v.allowBackorder || available > 0,
        lowStock: v.trackInventory && available > 0 && available <= v.lowStockThreshold,
      };
    });
    return {
      id: p.id, slug: p.slug, styleCode: p.styleCode, title: tr?.title ?? p.slug,
      shortDescription: tr?.shortDescription ?? null, description: tr?.description ?? null,
      seo: { title: tr?.seoTitle ?? tr?.title ?? p.slug, description: tr?.seoDescription ?? tr?.shortDescription ?? null },
      brand: p.brand, minPrice: money(p.minPrice), maxPrice: money(p.maxPrice),
      categories: p.categories.map((c) => ({ slug: c.category.slug, name: pickTranslation(c.category.translations, locale)?.name ?? c.category.slug, isPrimary: c.isPrimary })),
      images: p.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt, variantId: i.variantId })),
      options: [...options.values()].map((o) => ({ code: o.code, name: o.name, type: o.type, values: [...o.values.values()] })),
      variants,
    };
  }
}
