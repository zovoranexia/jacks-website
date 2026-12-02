import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@jackstl/database";
import { randomUUID } from "node:crypto";
import { PrismaService, Tx } from "../common/prisma/prisma.module";
import { AuthUser } from "../common/decorators";
import { D, money, pageArgs, pageMeta, pickTranslation, slugify } from "../common/helpers";
import { AuditService } from "../audit/audit.module";
import { AppConfig } from "../config/app-config";
import { sniffMime, StorageService } from "../storage/storage.service";
import { CatalogService } from "./catalog.service";
import type {
  AdminProductListQuery, AttributeCreateDto, AttributeValueCreateDto, BrandUpsertDto, CategoryUpsertDto, ImageUpdateDto,
  ImageUploadDto, ProductCreateDto, ProductUpdateDto, VariantAttributeRefDto, VariantCreateDto, VariantUpdateDto,
} from "./catalog.dto";

@Injectable()
export class CatalogAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly cfg: AppConfig,
  ) {}

  private requireEnglish(translations: { locale: string }[]) {
    if (!translations.some((t) => t.locale === "en")) throw new BadRequestException("An English (en) translation is required — it is the fallback for all other languages");
    const locales = translations.map((t) => t.locale);
    if (new Set(locales).size !== locales.length) throw new BadRequestException("Duplicate locale in translations");
  }

  private async uniqueSlug(model: "category" | "product" | "brand", base: string, excludeId?: string): Promise<string> {
    const root = slugify(base) || "item";
    for (let i = 0; i < 50; i++) {
      const slug = i === 0 ? root : `${root}-${i + 1}`;
      const clash = await (this.prisma[model] as unknown as { findFirst: (a: unknown) => Promise<unknown> }).findFirst({ where: { slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) } });
      if (!clash) return slug;
    }
    return `${root}-${randomUUID().slice(0, 6)}`;
  }

  // ================================================================== categories
  async listCategories() {
    const rows = await this.prisma.category.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { slug: "asc" }], include: { translations: true, _count: { select: { products: true } } } });
    return rows.map((c) => ({ ...c, name: pickTranslation(c.translations, "en")?.name ?? c.slug, productCount: c._count.products, _count: undefined }));
  }

  async createCategory(dto: CategoryUpsertDto, actor: AuthUser) {
    this.requireEnglish(dto.translations);
    const { translations, slug, ...rest } = dto;
    const en = translations.find((t) => t.locale === "en")!;
    const created = await this.prisma.category.create({
      data: { ...rest, slug: slug ?? (await this.uniqueSlug("category", en.name)), translations: { create: translations } },
      include: { translations: true },
    });
    await this.catalog.invalidate();
    await this.audit.recordSafe({ actor, action: "category.create", entityType: "Category", entityId: created.id, after: { slug: created.slug } });
    return created;
  }

  async updateCategory(id: string, dto: Partial<CategoryUpsertDto>, actor: AuthUser) {
    const existing = await this.prisma.category.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundException("Category not found");
    if (dto.parentId === id) throw new BadRequestException("A category cannot be its own parent");
    const { translations, ...rest } = dto;
    if (translations) {
      const locales = translations.map((t) => t.locale);
      if (new Set(locales).size !== locales.length) throw new BadRequestException("Duplicate locale in translations");
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      for (const t of translations ?? [])
        await tx.categoryTranslation.upsert({ where: { categoryId_locale: { categoryId: id, locale: t.locale } }, create: { categoryId: id, ...t }, update: t });
      return tx.category.update({ where: { id }, data: rest, include: { translations: true } });
    });
    await this.catalog.invalidate();
    await this.audit.recordSafe({ actor, action: "category.update", entityType: "Category", entityId: id });
    return updated;
  }

  async deleteCategory(id: string, actor: AuthUser) {
    const children = await this.prisma.category.count({ where: { parentId: id, deletedAt: null } });
    if (children) throw new ConflictException("Move or delete the sub-categories first");
    await this.prisma.category.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, isFeatured: false } });
    await this.catalog.invalidate();
    await this.audit.recordSafe({ actor, action: "category.delete", entityType: "Category", entityId: id });
  }

  // ================================================================== brands
  async listBrands() {
    return this.prisma.brand.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, include: { translations: true } });
  }

  async createBrand(dto: BrandUpsertDto, actor: AuthUser) {
    const { translations, slug, ...rest } = dto;
    const created = await this.prisma.brand.create({
      data: { ...rest, slug: slug ?? (await this.uniqueSlug("brand", dto.name)), translations: translations ? { create: translations } : undefined },
      include: { translations: true },
    });
    await this.catalog.invalidate();
    await this.audit.recordSafe({ actor, action: "brand.create", entityType: "Brand", entityId: created.id });
    return created;
  }

  async updateBrand(id: string, dto: Partial<BrandUpsertDto>, actor: AuthUser) {
    const { translations, ...rest } = dto;
    const updated = await this.prisma.$transaction(async (tx) => {
      for (const t of translations ?? [])
        await tx.brandTranslation.upsert({ where: { brandId_locale: { brandId: id, locale: t.locale } }, create: { brandId: id, ...t }, update: t });
      return tx.brand.update({ where: { id }, data: rest, include: { translations: true } });
    });
    await this.catalog.invalidate();
    await this.audit.recordSafe({ actor, action: "brand.update", entityType: "Brand", entityId: id });
    return updated;
  }

  async deleteBrand(id: string, actor: AuthUser) {
    await this.prisma.brand.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    await this.catalog.invalidate();
    await this.audit.recordSafe({ actor, action: "brand.delete", entityType: "Brand", entityId: id });
  }

  // ================================================================== attributes (size / colour dictionaries)
  async listAttributes() {
    return this.prisma.attribute.findMany({ orderBy: { sortOrder: "asc" }, include: { translations: true, values: { orderBy: { sortOrder: "asc" }, include: { translations: true } } } });
  }

  async createAttribute(dto: AttributeCreateDto, actor: AuthUser) {
    this.requireEnglish(dto.translations);
    const created = await this.prisma.attribute.create({
      data: { code: dto.code, type: dto.type as never, sortOrder: dto.sortOrder ?? 0, translations: { create: dto.translations } },
      include: { translations: true },
    });
    await this.audit.recordSafe({ actor, action: "attribute.create", entityType: "Attribute", entityId: created.id });
    return created;
  }

  async createAttributeValue(attributeCode: string, dto: AttributeValueCreateDto, actor: AuthUser) {
    this.requireEnglish(dto.translations);
    const attr = await this.prisma.attribute.findUnique({ where: { code: attributeCode } });
    if (!attr) throw new NotFoundException("Attribute not found");
    const created = await this.prisma.attributeValue.create({
      data: { attributeId: attr.id, code: dto.code, hex: dto.hex, sortOrder: dto.sortOrder ?? 0, translations: { create: dto.translations } },
      include: { translations: true },
    });
    await this.catalog.invalidate();
    await this.audit.recordSafe({ actor, action: "attribute.value.create", entityType: "AttributeValue", entityId: created.id });
    return created;
  }

  private async resolveAttributes(tx: Tx, refs: VariantAttributeRefDto[] = []) {
    const seen = new Set<string>();
    const out: { attributeId: string; attributeValueId: string }[] = [];
    for (const r of refs) {
      if (seen.has(r.attribute)) throw new BadRequestException(`Attribute "${r.attribute}" given twice for one variant`);
      seen.add(r.attribute);
      const value = await tx.attributeValue.findFirst({ where: { code: r.value, attribute: { code: r.attribute } } });
      if (!value) throw new BadRequestException(`Unknown attribute value ${r.attribute}=${r.value} (create it first)`);
      out.push({ attributeId: value.attributeId, attributeValueId: value.id });
    }
    return out;
  }

  // ================================================================== products
  private async syncPriceRange(tx: Tx, productId: string) {
    const agg = await tx.productVariant.aggregate({ where: { productId, isActive: true, deletedAt: null }, _min: { price: true }, _max: { price: true } });
    await tx.product.update({ where: { id: productId }, data: { minPrice: agg._min.price ?? 0, maxPrice: agg._max.price ?? 0 } });
  }

  private async assertCategories(tx: Tx, ids: string[]) {
    const found = await tx.category.count({ where: { id: { in: ids }, deletedAt: null } });
    if (found !== new Set(ids).size) throw new BadRequestException("One or more categories do not exist");
  }

  async listProducts(q: AdminProductListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.ProductWhereInput = {
      deletedAt: null,
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.categoryId ? { categories: { some: { categoryId: q.categoryId } } } : {}),
      ...(q.q
        ? { OR: [{ translations: { some: { title: { contains: q.q, mode: "insensitive" } } } }, { styleCode: { contains: q.q, mode: "insensitive" } }, { variants: { some: { sku: { contains: q.q, mode: "insensitive" } } } }] }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where, skip, take, orderBy: { createdAt: "desc" },
        include: { translations: { where: { locale: "en" } }, brand: { select: { name: true } }, images: { take: 1, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] }, variants: { where: { deletedAt: null }, select: { stockOnHand: true, stockReserved: true } } },
      }),
    ]);
    return {
      items: rows.map((p) => ({
        id: p.id, slug: p.slug, title: p.translations[0]?.title ?? p.slug, status: p.status, isFeatured: p.isFeatured, brand: p.brand?.name ?? null,
        minPrice: money(p.minPrice), maxPrice: money(p.maxPrice), image: p.images[0]?.url ?? null,
        variantCount: p.variants.length, stock: p.variants.reduce((s, v) => s + v.stockOnHand, 0),
      })),
      meta: pageMeta(total, page, pageSize),
    };
  }

  async getProduct(id: string) {
    const p = await this.prisma.product.findFirst({
      where: { id, deletedAt: null },
      include: {
        translations: true, brand: true, images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] }, categories: true,
        variants: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" }, include: { attributeValues: { include: { attribute: true, attributeValue: true } } } },
      },
    });
    if (!p) throw new NotFoundException("Product not found");
    return {
      ...p,
      minPrice: money(p.minPrice), maxPrice: money(p.maxPrice),
      variants: p.variants.map((v) => ({
        ...v, price: money(v.price), compareAtPrice: money(v.compareAtPrice), costPrice: money(v.costPrice), available: v.stockOnHand - v.stockReserved,
        attributes: v.attributeValues.map((a) => ({ attribute: a.attribute.code, value: a.attributeValue.code })), attributeValues: undefined,
      })),
    };
  }

  private variantData(v: VariantCreateDto | VariantUpdateDto) {
    return {
      ...(v.sku !== undefined ? { sku: v.sku } : {}),
      ...(v.barcode !== undefined ? { barcode: v.barcode || null } : {}),
      ...(v.price !== undefined ? { price: D(v.price) } : {}),
      ...(v.compareAtPrice !== undefined ? { compareAtPrice: v.compareAtPrice === null ? null : D(v.compareAtPrice) } : {}),
      ...(v.costPrice !== undefined ? { costPrice: v.costPrice === null ? null : D(v.costPrice) } : {}),
      ...(v.weightGrams !== undefined ? { weightGrams: v.weightGrams } : {}),
      ...(v.lowStockThreshold !== undefined ? { lowStockThreshold: v.lowStockThreshold } : {}),
      ...(v.trackInventory !== undefined ? { trackInventory: v.trackInventory } : {}),
      ...(v.allowBackorder !== undefined ? { allowBackorder: v.allowBackorder } : {}),
      ...(v.isActive !== undefined ? { isActive: v.isActive } : {}),
      ...(v.sortOrder !== undefined ? { sortOrder: v.sortOrder } : {}),
    };
  }

  async createProduct(dto: ProductCreateDto, actor: AuthUser) {
    this.requireEnglish(dto.translations);
    const skus = dto.variants.map((v) => v.sku.toLowerCase());
    if (new Set(skus).size !== skus.length) throw new BadRequestException("Duplicate SKU in request");
    for (const v of dto.variants) if (v.compareAtPrice && D(v.compareAtPrice).lessThan(D(v.price))) throw new BadRequestException(`compareAtPrice must be ≥ price for ${v.sku}`);
    const en = dto.translations.find((t) => t.locale === "en")!;
    const slug = dto.slug ?? (await this.uniqueSlug("product", en.title));
    const primary = dto.primaryCategoryId && dto.categoryIds.includes(dto.primaryCategoryId) ? dto.primaryCategoryId : dto.categoryIds[0]!;

    const created = await this.prisma.$transaction(async (tx) => {
      await this.assertCategories(tx, dto.categoryIds);
      const product = await tx.product.create({
        data: {
          slug, styleCode: dto.styleCode, brandId: dto.brandId, status: (dto.status as never) ?? "DRAFT", isFeatured: dto.isFeatured ?? false,
          publishedAt: dto.status === "ACTIVE" ? new Date() : null,
          translations: { create: dto.translations },
          categories: { create: [...new Set(dto.categoryIds)].map((categoryId) => ({ categoryId, isPrimary: categoryId === primary })) },
        },
      });
      for (const [i, v] of dto.variants.entries()) {
        const attrs = await this.resolveAttributes(tx, v.attributes);
        const variant = await tx.productVariant.create({
          data: {
            ...this.variantData(v), productId: product.id, sku: v.sku, price: D(v.price), sortOrder: v.sortOrder ?? i,
            stockOnHand: v.stockOnHand ?? 0,
            attributeValues: { create: attrs },
          },
        });
        if ((v.stockOnHand ?? 0) > 0)
          await tx.stockMovement.create({ data: { variantId: variant.id, type: "RECEIPT", deltaOnHand: v.stockOnHand!, onHandAfter: v.stockOnHand!, reservedAfter: 0, reason: "Initial stock", actorId: actor.id } });
      }
      await this.syncPriceRange(tx, product.id);
      await this.audit.record({ actor, action: "product.create", entityType: "Product", entityId: product.id, after: { slug, variants: dto.variants.length } }, tx);
      return product;
    });
    await this.catalog.invalidate();
    return this.getProduct(created.id);
  }

  async updateProduct(id: string, dto: ProductUpdateDto, actor: AuthUser) {
    const existing = await this.prisma.product.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundException("Product not found");
    if (dto.translations) {
      const locales = dto.translations.map((t) => t.locale);
      if (new Set(locales).size !== locales.length) throw new BadRequestException("Duplicate locale in translations");
    }
    await this.prisma.$transaction(async (tx) => {
      const { translations, categoryIds, primaryCategoryId, status, ...rest } = dto;
      for (const t of translations ?? [])
        await tx.productTranslation.upsert({ where: { productId_locale: { productId: id, locale: t.locale } }, create: { productId: id, ...t }, update: t });
      if (categoryIds) {
        await this.assertCategories(tx, categoryIds);
        const primary = primaryCategoryId && categoryIds.includes(primaryCategoryId) ? primaryCategoryId : categoryIds[0]!;
        await tx.productCategory.deleteMany({ where: { productId: id } });
        await tx.productCategory.createMany({ data: [...new Set(categoryIds)].map((categoryId) => ({ productId: id, categoryId, isPrimary: categoryId === primary })) });
      }
      await tx.product.update({
        where: { id },
        data: { ...rest, ...(status ? { status: status as never, publishedAt: status === "ACTIVE" ? existing.publishedAt ?? new Date() : existing.publishedAt } : {}) },
      });
      if (status === "ACTIVE") {
        const en = await tx.productTranslation.count({ where: { productId: id, locale: "en" } });
        const variants = await tx.productVariant.count({ where: { productId: id, isActive: true, deletedAt: null } });
        if (!en || !variants) throw new BadRequestException("A product needs an English translation and at least one active variant before it can go live");
      }
      await this.audit.record({ actor, action: status && status !== existing.status ? `product.status.${status.toLowerCase()}` : "product.update", entityType: "Product", entityId: id, before: { status: existing.status } , after: { status: status ?? existing.status } }, tx);
    });
    await this.catalog.invalidate();
    return this.getProduct(id);
  }

  async archiveProduct(id: string, actor: AuthUser) {
    const res = await this.prisma.product.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date(), status: "ARCHIVED" } });
    if (!res.count) throw new NotFoundException("Product not found");
    await this.catalog.invalidate();
    await this.audit.recordSafe({ actor, action: "product.delete", entityType: "Product", entityId: id });
  }

  // ---- variants
  async addVariant(productId: string, dto: VariantCreateDto, actor: AuthUser) {
    if (!(await this.prisma.product.findFirst({ where: { id: productId, deletedAt: null } }))) throw new NotFoundException("Product not found");
    await this.prisma.$transaction(async (tx) => {
      const attrs = await this.resolveAttributes(tx, dto.attributes);
      const variant = await tx.productVariant.create({
        data: { ...this.variantData(dto), productId, sku: dto.sku, price: D(dto.price), stockOnHand: dto.stockOnHand ?? 0, attributeValues: { create: attrs } },
      });
      if ((dto.stockOnHand ?? 0) > 0)
        await tx.stockMovement.create({ data: { variantId: variant.id, type: "RECEIPT", deltaOnHand: dto.stockOnHand!, onHandAfter: dto.stockOnHand!, reservedAfter: 0, reason: "Initial stock", actorId: actor.id } });
      await this.syncPriceRange(tx, productId);
      await this.audit.record({ actor, action: "product.variant.create", entityType: "ProductVariant", entityId: variant.id, after: { sku: dto.sku, price: dto.price } }, tx);
    });
    await this.catalog.invalidate();
    return this.getProduct(productId);
  }

  async updateVariant(variantId: string, dto: VariantUpdateDto, actor: AuthUser) {
    const existing = await this.prisma.productVariant.findFirst({ where: { id: variantId, deletedAt: null } });
    if (!existing) throw new NotFoundException("Variant not found");
    const nextPrice = dto.price !== undefined ? D(dto.price) : existing.price;
    const nextCompare = dto.compareAtPrice !== undefined ? (dto.compareAtPrice === null ? null : D(dto.compareAtPrice)) : existing.compareAtPrice;
    if (nextCompare && nextCompare.lessThan(nextPrice)) throw new BadRequestException("compareAtPrice must be ≥ price");
    await this.prisma.$transaction(async (tx) => {
      if (dto.attributes) {
        const attrs = await this.resolveAttributes(tx, dto.attributes);
        await tx.variantAttributeValue.deleteMany({ where: { variantId } });
        await tx.variantAttributeValue.createMany({ data: attrs.map((a) => ({ variantId, ...a })) });
      }
      await tx.productVariant.update({ where: { id: variantId }, data: this.variantData(dto) });
      await this.syncPriceRange(tx, existing.productId);
      const priceChanged = dto.price !== undefined && !nextPrice.equals(existing.price);
      await this.audit.record({
        actor, action: priceChanged ? "product.variant.price.change" : "product.variant.update", entityType: "ProductVariant", entityId: variantId,
        before: { price: existing.price.toFixed(2), isActive: existing.isActive }, after: { price: nextPrice.toFixed(2), isActive: dto.isActive ?? existing.isActive },
      }, tx);
    });
    await this.catalog.invalidate();
    return this.getProduct(existing.productId);
  }

  async deleteVariant(variantId: string, actor: AuthUser) {
    const v = await this.prisma.productVariant.findFirst({ where: { id: variantId, deletedAt: null } });
    if (!v) throw new NotFoundException("Variant not found");
    await this.prisma.$transaction(async (tx) => {
      await tx.productVariant.update({ where: { id: variantId }, data: { deletedAt: new Date(), isActive: false } });
      await tx.cartItem.deleteMany({ where: { variantId } });
      await this.syncPriceRange(tx, v.productId);
      await this.audit.record({ actor, action: "product.variant.delete", entityType: "ProductVariant", entityId: variantId }, tx);
    });
    await this.catalog.invalidate();
  }

  // ---- images (stored in the PUBLIC bucket; MIME sniffed from magic bytes)
  async uploadImage(productId: string, file: Express.Multer.File | undefined, dto: ImageUploadDto, actor: AuthUser) {
    if (!file) throw new BadRequestException("Image file is required (field name: file)");
    const kind = sniffMime(file.buffer);
    if (!kind || !kind.mime.startsWith("image/")) throw new BadRequestException("Only JPEG, PNG or WebP images are allowed");
    if (file.size > this.cfg.env.UPLOAD_MAX_IMAGE_BYTES) throw new BadRequestException("Image too large");
    if (!(await this.prisma.product.findFirst({ where: { id: productId, deletedAt: null } }))) throw new NotFoundException("Product not found");
    if (dto.variantId && !(await this.prisma.productVariant.findFirst({ where: { id: dto.variantId, productId } }))) throw new BadRequestException("Variant does not belong to this product");

    const key = `products/${productId}/${randomUUID()}.${kind.ext}`;
    await this.storage.put("public", key, file.buffer, kind.mime);
    const image = await this.prisma.$transaction(async (tx) => {
      const count = await tx.productImage.count({ where: { productId } });
      const makePrimary = dto.isPrimary || count === 0;
      if (makePrimary) await tx.productImage.updateMany({ where: { productId, isPrimary: true }, data: { isPrimary: false } });
      return tx.productImage.create({ data: { productId, variantId: dto.variantId, storageKey: key, url: this.storage.publicUrl(key), alt: dto.alt, sortOrder: count, isPrimary: makePrimary } });
    });
    await this.catalog.invalidate();
    await this.audit.recordSafe({ actor, action: "product.image.upload", entityType: "Product", entityId: productId, after: { imageId: image.id } });
    return image;
  }

  async updateImage(imageId: string, dto: ImageUpdateDto) {
    const img = await this.prisma.productImage.findUnique({ where: { id: imageId } });
    if (!img) throw new NotFoundException("Image not found");
    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary) await tx.productImage.updateMany({ where: { productId: img.productId, isPrimary: true, NOT: { id: imageId } }, data: { isPrimary: false } });
      return tx.productImage.update({ where: { id: imageId }, data: dto });
    });
    await this.catalog.invalidate();
    return updated;
  }

  async deleteImage(imageId: string) {
    const img = await this.prisma.productImage.findUnique({ where: { id: imageId } });
    if (!img) throw new NotFoundException("Image not found");
    await this.prisma.productImage.delete({ where: { id: imageId } });
    await this.storage.delete("public", img.storageKey);
    if (img.isPrimary) {
      const next = await this.prisma.productImage.findFirst({ where: { productId: img.productId }, orderBy: { sortOrder: "asc" } });
      if (next) await this.prisma.productImage.update({ where: { id: next.id }, data: { isPrimary: true } });
    }
    await this.catalog.invalidate();
  }
}
