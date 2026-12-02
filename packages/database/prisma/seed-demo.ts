/**
 * DEMO catalogue (development / staging only — never run in production).
 * Sample products across Men · Women · Kids · Fragrances · Watches · Home & Living, with fictional
 * brand names, placeholder illustrations (apps/storefront/public/demo) and the translated storefront copy.
 * Idempotent: re-running updates copy and skips products that already exist.
 */
import fs from "node:fs";
import path from "node:path";
import { LOCALE_CODES } from "@jackstl/shared";
import type { PrismaClient } from "../src/index";

const I18N_DIR = path.resolve(__dirname, "seed-data/i18n");

interface I18n {
  announcement: string;
  heroSlides: { headline: string; subtitle: string; shopNow: string; explore: string }[];
  categories: Record<string, string>;
  tiers: Record<string, { name: string; description: string }>;
  store: { description: string; pickupNotes: string };
}
export function loadI18n(): Record<string, I18n> {
  const out: Record<string, I18n> = {};
  for (const l of LOCALE_CODES) {
    const f = path.join(I18N_DIR, `${l}.json`);
    if (fs.existsSync(f)) out[l] = JSON.parse(fs.readFileSync(f, "utf8")) as I18n;
  }
  return out;
}

// ----------------------------------------------------------------------------------------- catalogue
const SIZES = ["s", "m", "l", "xl"];
type Spec = { title: string; blurb: string; brand: string; price: string; was?: string; colors?: string[]; sizes?: boolean; stock?: number; style: string };

const CATALOGUE: Record<string, Spec[]> = {
  men: [
    { title: "Linen Button Shirt", blurb: "Breathable linen-blend shirt, perfect for Dili's warm days.", brand: "Dili Denim Co.", price: "34.90", colors: ["olive", "navy"], sizes: true, style: "MSH" },
    { title: "Classic Cotton Polo", blurb: "Soft piqué cotton polo with a relaxed fit.", brand: "Jack's Essentials", price: "24.90", was: "29.90", colors: ["navy", "white", "black"], sizes: true, style: "MPL" },
    { title: "Slim Fit Chinos", blurb: "Stretch-cotton chinos that go from office to weekend.", brand: "Dili Denim Co.", price: "39.90", colors: ["beige", "navy"], sizes: true, style: "MCH" },
    { title: "Everyday Graphic Tee", blurb: "Heavyweight cotton tee with a Timor-inspired print.", brand: "Jack's Essentials", price: "14.90", colors: ["white", "black"], sizes: true, style: "MTE" },
    { title: "Cargo Shorts", blurb: "Utility shorts with deep pockets and a comfortable cut.", brand: "Dili Denim Co.", price: "27.90", colors: ["olive", "beige"], sizes: true, style: "MCS" },
    { title: "Lightweight Bomber Jacket", blurb: "A light layer for cooler highland evenings.", brand: "Jack's Essentials", price: "59.90", was: "74.90", colors: ["olive", "black"], sizes: true, stock: 6, style: "MBJ" },
  ],
  women: [
    { title: "Wrap Midi Dress", blurb: "Flattering wrap silhouette in a flowing, lightweight fabric.", brand: "Atauro Atelier", price: "44.90", colors: ["red", "navy"], sizes: true, style: "WWD" },
    { title: "Floral Summer Dress", blurb: "Easy-wearing floral print with an adjustable waist tie.", brand: "Atauro Atelier", price: "38.90", was: "49.90", colors: ["pink", "blue"], sizes: true, style: "WFD" },
    { title: "Relaxed Linen Blouse", blurb: "Airy linen-blend blouse with button-front detail.", brand: "Jack's Essentials", price: "29.90", colors: ["white", "beige"], sizes: true, style: "WLB" },
    { title: "High-Waist Straight Jeans", blurb: "Classic high-rise denim with a flattering straight leg.", brand: "Dili Denim Co.", price: "42.90", colors: ["blue", "black"], sizes: true, style: "WHJ" },
    { title: "Pleated Midi Skirt", blurb: "Fluid pleats that move beautifully; elastic waist for comfort.", brand: "Atauro Atelier", price: "32.90", colors: ["gold", "black"], sizes: true, style: "WPS" },
    { title: "Soft Knit Cardigan", blurb: "Cosy open-front cardigan for air-conditioned days.", brand: "Jack's Essentials", price: "36.90", colors: ["grey", "pink"], sizes: true, stock: 0, style: "WKC" },
  ],
  kids: [
    { title: "Kids Dino Print Tee", blurb: "Soft cotton tee with a fun dinosaur print.", brand: "Little Jack's", price: "9.90", colors: ["blue", "olive"], sizes: true, style: "KDT" },
    { title: "Girls Party Dress", blurb: "Twirl-worthy dress with a soft tulle skirt.", brand: "Little Jack's", price: "24.90", was: "29.90", colors: ["pink", "red"], sizes: true, style: "KPD" },
    { title: "Boys Everyday Shorts", blurb: "Durable pull-on shorts built for playtime.", brand: "Little Jack's", price: "12.90", colors: ["navy", "grey"], sizes: true, style: "KBS" },
    { title: "Kids Zip Hoodie", blurb: "Cosy fleece-lined hoodie with a full zip.", brand: "Little Jack's", price: "21.90", colors: ["grey", "blue"], sizes: true, style: "KZH" },
    { title: "Baby Cotton Romper", blurb: "Gentle on skin, with easy snap buttons.", brand: "Little Jack's", price: "13.90", colors: ["white", "pink"], style: "KBR" },
  ],
  fragrances: [
    { title: "Aqua Noir Eau de Toilette 100ml", blurb: "Fresh aquatic opening with woody, amber depth.", brand: "Maré Parfums", price: "49.90", style: "FAN" },
    { title: "Rose Petal Eau de Parfum 50ml", blurb: "A romantic bouquet of rose, peony and white musk.", brand: "Maré Parfums", price: "54.90", was: "64.90", style: "FRP" },
    { title: "Citrus Sunrise Cologne 100ml", blurb: "Bright bergamot and lime with a clean cedar finish.", brand: "Maré Parfums", price: "29.90", style: "FCS" },
    { title: "Oud Intense Eau de Parfum 75ml", blurb: "Rich oud, saffron and leather for evenings out.", brand: "Maré Parfums", price: "89.90", stock: 4, style: "FOI" },
  ],
  watches: [
    { title: "Classic Steel Quartz Watch", blurb: "Stainless-steel case, sunray dial, 5 ATM water resistance.", brand: "Timor Time", price: "79.90", colors: ["silver", "gold", "black"], style: "TCS" },
    { title: "Minimalist Leather Watch", blurb: "Slim 38mm case with a genuine-leather strap.", brand: "Timor Time", price: "64.90", was: "79.90", colors: ["black", "beige"], style: "TML" },
    { title: "Sport Digital Watch", blurb: "Shock-resistant, 100m water resistant, with stopwatch & alarm.", brand: "Timor Time", price: "39.90", colors: ["black", "blue"], style: "TSD" },
    { title: "Ladies Rose Gold Watch", blurb: "Elegant bracelet watch with a mother-of-pearl dial.", brand: "Timor Time", price: "99.90", colors: ["gold", "silver"], style: "TLR" },
  ],
  "home-living": [
    { title: "Hand-Glazed Ceramic Vase", blurb: "Statement vase with a reactive glaze — no two are alike.", brand: "Atauro Home", price: "26.90", colors: ["blue", "red"], style: "HCV" },
    { title: "Cotton Cushion Cover", blurb: "Textured cotton cover, 45×45 cm, concealed zip.", brand: "Atauro Home", price: "11.90", colors: ["beige", "olive", "navy"], style: "HCC" },
    { title: "Scented Candle Set (3)", blurb: "Three hand-poured soy candles in coconut, vanilla & lemongrass.", brand: "Atauro Home", price: "22.90", was: "27.90", style: "HSC" },
    { title: "Woven Storage Basket", blurb: "Handwoven basket — tidy storage with a natural look.", brand: "Atauro Home", price: "18.90", colors: ["beige"], style: "HWB" },
    { title: "Bath Towel Set (2)", blurb: "Plush 100% cotton towels, quick-drying and soft.", brand: "Jack's Essentials", price: "31.90", colors: ["white", "grey", "navy"], style: "HBT" },
  ],
};

const slugify = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export async function seedDemo(prisma: PrismaClient) {
  const i18n = loadI18n();
  const en = i18n.en;
  if (!en) throw new Error("seed-data/i18n/en.json is missing");
  const locales = Object.keys(i18n);

  // ---- categories (+ translations in every available language)
  const catIds: Record<string, string> = {};
  const order = ["men", "women", "kids", "fragrances", "watches", "home-living"];
  const featuredOrder = ["women", "men", "kids", "fragrances"]; // matches the design's four cards
  for (const [i, slug] of order.entries()) {
    const featuredIdx = featuredOrder.indexOf(slug);
    const cat = await prisma.category.upsert({
      where: { slug },
      create: { slug, sortOrder: i, imageUrl: `/demo/${slug}-1.svg`, isFeatured: featuredIdx >= 0, featuredSortOrder: Math.max(featuredIdx, 0) },
      update: { sortOrder: i, imageUrl: `/demo/${slug}-1.svg`, isFeatured: featuredIdx >= 0, featuredSortOrder: Math.max(featuredIdx, 0) },
    });
    catIds[slug] = cat.id;
    for (const l of locales) {
      const name = i18n[l]!.categories[slug];
      if (name) await prisma.categoryTranslation.upsert({ where: { categoryId_locale: { categoryId: cat.id, locale: l } }, create: { categoryId: cat.id, locale: l, name }, update: { name } });
    }
  }

  // ---- hero banners (3 slides, every language)
  const heroCount = await prisma.banner.count({ where: { placement: "HERO" } });
  if (heroCount === 0) {
    for (let i = 0; i < en.heroSlides.length; i++) {
      const b = await prisma.banner.create({ data: { placement: "HERO", imageUrl: `/demo/hero-${i + 1}.svg`, primaryCtaUrl: "/shop", secondaryCtaUrl: i === 0 ? "/c/women" : i === 1 ? "/c/men" : "/c/fragrances", sortOrder: i } });
      for (const l of locales) {
        const s = i18n[l]!.heroSlides[i];
        if (s) await prisma.bannerTranslation.create({ data: { bannerId: b.id, locale: l, headline: s.headline, subtitle: s.subtitle, primaryCtaLabel: s.shopNow, secondaryCtaLabel: s.explore } });
      }
    }
  }

  // ---- brands
  const brandIds: Record<string, string> = {};
  for (const name of new Set(Object.values(CATALOGUE).flatMap((l) => l.map((p) => p.brand)))) {
    const slug = slugify(name);
    brandIds[name] = (await prisma.brand.upsert({ where: { slug }, create: { slug, name }, update: {} })).id;
  }

  // ---- products
  const attrs = await prisma.attribute.findMany({ include: { values: true } });
  const sizeAttr = attrs.find((a) => a.code === "size")!;
  const colorAttr = attrs.find((a) => a.code === "color")!;
  const valueId = (attr: typeof sizeAttr, code: string) => attr.values.find((v) => v.code === code)!.id;
  const flashTargets: string[] = [];
  let created = 0;

  for (const [catSlug, specs] of Object.entries(CATALOGUE)) {
    for (const [n, p] of specs.entries()) {
      const slug = slugify(p.title);
      if (await prisma.product.findUnique({ where: { slug } })) continue;
      const colors = p.colors ?? [null];
      const sizes = p.sizes ? SIZES : [null];
      const baseStock = p.stock ?? 12 + ((n * 7) % 24);
      const product = await prisma.product.create({
        data: {
          slug, styleCode: p.style, brandId: brandIds[p.brand], status: "ACTIVE", publishedAt: new Date(Date.now() - (specs.length - n) * 3_600_000 * 20), isFeatured: n === 0 || p.was !== undefined,
          translations: { create: [{ locale: "en", title: p.title, shortDescription: p.blurb, description: `${p.blurb}\n\nSample product for the Jack's demo catalogue.` }] },
          categories: { create: [{ categoryId: catIds[catSlug]!, isPrimary: true }] },
          images: { create: [1, 2, 3].slice(0, 2).map((k, idx) => ({ storageKey: `demo/${catSlug}-${((n + idx) % 3) + 1}.svg`, url: `/demo/${catSlug}-${((n + idx) % 3) + 1}.svg`, alt: p.title, sortOrder: idx, isPrimary: idx === 0 })) },
        },
      });
      let vi = 0;
      for (const color of colors) for (const size of sizes) {
        const sku = `JK-${p.style}-${size ? size.toUpperCase() : "OS"}-${color ? color.toUpperCase().slice(0, 3) : "STD"}`;
        const v = await prisma.productVariant.create({
          data: {
            productId: product.id, sku, price: p.price, compareAtPrice: p.was, sortOrder: vi++, stockOnHand: p.stock === 0 ? 0 : baseStock + (vi % 5), lowStockThreshold: 3,
            attributeValues: { create: [...(size ? [{ attributeId: sizeAttr.id, attributeValueId: valueId(sizeAttr, size) }] : []), ...(color ? [{ attributeId: colorAttr.id, attributeValueId: valueId(colorAttr, color) }] : [])] },
          },
        });
        if (v.stockOnHand > 0) await prisma.stockMovement.create({ data: { variantId: v.id, type: "RECEIPT", deltaOnHand: v.stockOnHand, onHandAfter: v.stockOnHand, reservedAfter: 0, reason: "Demo seed" } });
        if (p.title === "Sport Digital Watch") flashTargets.push(v.id);
      }
      await prisma.product.update({ where: { id: product.id }, data: { minPrice: p.price, maxPrice: p.price } });
      created++;
    }
  }

  // ---- promo code + flash sale + policy page templates
  await prisma.discountCode.upsert({ where: { code: "WELCOME10" }, create: { code: "WELCOME10", description: "10% off your order over $20 (demo)", type: "PERCENTAGE", value: 10, minOrderAmount: 20, maxDiscountAmount: 25 }, update: {} });
  if (flashTargets.length && !(await prisma.flashSale.findUnique({ where: { slug: "demo-flash-sale" } }))) {
    const sale = await prisma.flashSale.create({ data: { slug: "demo-flash-sale", startsAt: new Date(Date.now() - 86_400_000), endsAt: new Date(Date.now() + 30 * 86_400_000), translations: { create: [{ locale: "en", title: "Weekend watch flash sale" }] } } });
    for (const variantId of flashTargets) await prisma.flashSaleItem.create({ data: { flashSaleId: sale.id, variantId, salePrice: "29.90", quantityLimit: 20 } });
  }
  const pages: [string, string, string][] = [
    ["terms", "Terms & conditions", "These are placeholder terms for the Jack's demo store. Replace this text (Backoffice → CMS) with your reviewed legal terms before launch."],
    ["privacy", "Privacy policy", "Placeholder privacy policy. Replace with your reviewed policy before launch. We only collect the details needed to process your order and run the Rewards Club."],
    ["delivery-info", "Delivery & pickup", "Pick up free at Jack's, Timor Plaza, Dili. We deliver to all 14 municipalities of Timor-Leste; the fee and estimated time depend on the municipality and are shown at checkout."],
  ];
  for (const [slug, title, body] of pages) {
    const page = await prisma.cmsPage.upsert({ where: { slug }, create: { slug, isPublished: true }, update: {} });
    await prisma.cmsPageTranslation.upsert({ where: { pageId_locale: { pageId: page.id, locale: "en" } }, create: { pageId: page.id, locale: "en", title, body }, update: {} });
  }

  console.log(`   demo catalogue: ${created} new product(s), ${locales.length} language(s) of copy`);
}
