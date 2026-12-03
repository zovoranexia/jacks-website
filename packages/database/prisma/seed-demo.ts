/**
 * DEMO catalogue (development / staging only — never run in production).
 * Products come from the store's Christmas promo posters (images in apps/storefront/public/catalog, named by item
 * code), with the item codes, prices, sizes and materials printed on them. Copy is English only and falls back for
 * every other language. Anything the posters don't state (stock levels, and the sizes of shoes / the RC shirt) is
 * a placeholder to edit in the Backoffice.
 * Idempotent: re-running updates category copy and skips products that already exist. Products of the earlier
 * placeholder catalogue are archived (not deleted — they may be referenced by orders).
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
const range = (from: number, to: number, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => String(from + i * step));
const WAIST = range(28, 38); //     skirts (poster: 28–38)
const DRESS = range(8, 18, 2); //   8–18
const DRESS_10_16 = range(10, 16, 2);

interface Spec {
  /** item code printed on the poster — also the style code */
  code: string;
  title: string;
  blurb: string;
  brand: string;
  price: string;
  colors?: string[];
  sizes?: string[];
  /** units per variant (default: varied 12–35); 0 = sold out */
  stock?: number;
  /** files in apps/storefront/public/catalog (first = cover) */
  images: string[];
  /** explicit SKU per colour when the posters give one SKU per variant */
  skus?: Record<string, string>;
  featured?: boolean;
}

const CATALOGUE: Record<string, Spec[]> = {
  women: [
    { code: "516499", title: "Formal Stretchable Shirt", blurb: "Short-sleeve collared shirt in a stretch fabric. Polyester, spandex and cotton.", brand: "Jackie K", price: "12.95", colors: ["pink", "white"], sizes: WAIST, images: ["516499-535868-pink-blue", "516499-535868-white-green"] },
    { code: "535868", title: "Layered 7/8 Skirt", blurb: "Tiered 7/8-length skirt with an elasticated waist. Cotton.", brand: "Jackie K", price: "12.95", colors: ["blue", "green"], sizes: WAIST, images: ["516499-535868-pink-blue", "516499-535868-white-green"] },
    { code: "535767", title: "Coordinate Set", blurb: "Sleeveless embroidered-print top with matching wide-leg trousers. Nylon and viscose.", brand: "Jackie K", price: "19.95", colors: ["navy", "green"], sizes: DRESS, images: ["535767-green", "535767-navy"], featured: true },
    { code: "535768", title: "Maxi Dress", blurb: "Tiered maxi dress with a V neckline, elasticated waist and flutter sleeves. Viscose.", brand: "Jackie K", price: "17.95", colors: ["navy", "pink"], sizes: DRESS, images: ["535768-navy", "535768-pink"], featured: true },
    { code: "535765", title: "Crop Top & Tiered Skirt Set", blurb: "Strappy crop top and tiered maxi skirt with a printed border. Viscose.", brand: "Jackie K", price: "19.95", colors: ["white", "black"], sizes: DRESS, images: ["535765-white", "535765-black"] },
    { code: "535745", title: "Sleeveless Dress with Front Zip", blurb: "Sleeveless midi dress with a front zip and a watercolour leaf print. Nylon and viscose.", brand: "Jackie K", price: "17.95", colors: ["brown", "blue"], sizes: DRESS_10_16, images: ["535745"] },
    { code: "535741", title: "Solid S/S Dress", blurb: "Belted short-sleeve midi dress with a collared V neckline and side pockets. Nylon and viscose.", brand: "Jackie K", price: "15.95", colors: ["black", "brown"], sizes: DRESS_10_16, images: ["535741-black-brown"] },
    { code: "524248", title: "Balloon Sleeve S/S Top", blurb: "Button-front top with balloon sleeves. Polyester.", brand: "Jackie K", price: "9.95", colors: ["navy"], sizes: DRESS, stock: 0, images: ["524248-535759"] },
    { code: "535759", title: "Linen Look Mini Skirt", blurb: "Mini skirt with patch pockets in a linen-look fabric. Nylon and viscose.", brand: "Jackie K", price: "11.95", colors: ["olive"], sizes: WAIST, images: ["524248-535759"] },
    { code: "500244", title: "Soda Ladies Synthetic Sandals", blurb: "Block-heel ankle-strap sandals from Soda, the Brazilian brand.", brand: "Soda", price: "39.95", colors: ["black"], sizes: range(36, 41), stock: 6, images: ["500244"] },
  ],
  men: [
    { code: "499362", title: "Rip Cur Men's Raw Energy Cord S/S Shirt", blurb: "Short-sleeve corduroy shirt with a chest pocket and embroidered logo.", brand: "Rip Cur", price: "35.95", colors: ["brown"], sizes: ["s", "m", "l", "xl"], images: ["499362"], featured: true },
    { code: "535699", title: "Jackie K Vidia Backpack", blurb: "Roomy printed backpack with three zip compartments and mesh side pockets.", brand: "Jackie K", price: "16.95", colors: ["blue"], images: ["535699"], featured: true },
  ],
  kids: [
    { code: "542232", title: "Infant Girls Lace Dress", blurb: "Short-sleeve lace dress with a tie back. Cotton.", brand: "Katchi Kids", price: "10.95", colors: ["purple"], sizes: DRESS, images: ["542232-purple"], featured: true },
    { code: "535680", title: "Casual Bell S/S Top", blurb: "Short-sleeve top with bell sleeves and a leaf print. Polyester and cotton.", brand: "Jackie K", price: "8.95", colors: ["green"], sizes: DRESS_10_16, images: ["535680-535872"] },
    { code: "535872", title: "Solid Mini Skirt", blurb: "Tiered mini skirt with an elasticated waist. Polyester and cotton.", brand: "Jackie K", price: "8.95", colors: ["navy"], sizes: DRESS_10_16, images: ["535680-535872"] },
    { code: "532447", title: "KK Dino Space Backpack", blurb: "Kids' backpack with a space-and-astronaut print and a mesh side pocket.", brand: "Katchi Kids", price: "12.95", images: ["532447"] },
    { code: "508786", title: "Kids Crocs Shoes", blurb: "Lightweight two-buckle sandals with a heel strap.", brand: "Katchi Kids", price: "7.50", colors: ["pink"], sizes: range(28, 33), images: ["508786"] },
  ],
  fragrances: [
    { code: "392469", title: "Elizabeth Arden Red Door 100ml EDT", blurb: "Elizabeth Arden's Red Door eau de toilette for women, 100ml.", brand: "Elizabeth Arden", price: "59.00", images: ["392469"], featured: true },
    // The poster lists four SKUs (556174/76/77/78) for four scents; the pairing below follows the order they appear.
    { code: "556174", title: "Charlie Body Spray 75ml", blurb: "Charlie body spray, 75ml — Pink, Black, Peach and Enchant.", brand: "Charlie", price: "9.50", colors: ["pink", "black", "beige", "teal"], skus: { pink: "556174", black: "556176", beige: "556177", teal: "556178" }, images: ["556174"] },
  ],
};

/** Categories with a photo in apps/storefront/public/categories (crops of the campaign photography). */
const CATEGORY_PHOTOS = new Set(["women", "men", "kids", "fragrances"]);

/** Titles of the earlier placeholder catalogue — archived on re-seed so only the real products are on sale. */
const LEGACY_TITLES = [
  "Linen Button Shirt", "Classic Cotton Polo", "Slim Fit Chinos", "Everyday Graphic Tee", "Cargo Shorts", "Lightweight Bomber Jacket",
  "Wrap Midi Dress", "Floral Summer Dress", "Relaxed Linen Blouse", "High-Waist Straight Jeans", "Pleated Midi Skirt", "Soft Knit Cardigan",
  "Kids Dino Print Tee", "Girls Party Dress", "Boys Everyday Shorts", "Kids Zip Hoodie", "Baby Cotton Romper",
  "Aqua Noir Eau de Toilette 100ml", "Rose Petal Eau de Parfum 50ml", "Citrus Sunrise Cologne 100ml", "Oud Intense Eau de Parfum 75ml",
  "Classic Steel Quartz Watch", "Minimalist Leather Watch", "Sport Digital Watch", "Ladies Rose Gold Watch",
  "Hand-Glazed Ceramic Vase", "Cotton Cushion Cover", "Scented Candle Set (3)", "Woven Storage Basket", "Bath Towel Set (2)",
];

const slugify = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export async function seedDemo(prisma: PrismaClient) {
  const i18n = loadI18n();
  const en = i18n.en;
  if (!en) throw new Error("seed-data/i18n/en.json is missing");
  const locales = Object.keys(i18n);

  // ---- categories (+ translations in every available language). A category with no products stays hidden.
  const catIds: Record<string, string> = {};
  const order = ["men", "women", "kids", "fragrances", "watches", "home-living"];
  const featuredOrder = ["women", "men", "kids", "fragrances"]; // matches the design's four cards
  for (const [i, slug] of order.entries()) {
    const featuredIdx = featuredOrder.indexOf(slug);
    const hasProducts = (CATALOGUE[slug]?.length ?? 0) > 0;
    const data = { sortOrder: i, isActive: hasProducts, isFeatured: featuredIdx >= 0 && hasProducts, featuredSortOrder: Math.max(featuredIdx, 0) };
    // photo tiles (apps/storefront/public/categories) for the categories that have one, the old illustration otherwise
    const imageUrl = CATEGORY_PHOTOS.has(slug) ? `/categories/${slug}.webp` : `/demo/${slug}-1.svg`;
    const cat = await prisma.category.upsert({ where: { slug }, create: { slug, imageUrl, ...data }, update: data });
    // only replace a placeholder illustration — never an image someone uploaded in the Backoffice
    if (CATEGORY_PHOTOS.has(slug)) await prisma.category.updateMany({ where: { id: cat.id, imageUrl: { startsWith: "/demo/" } }, data: { imageUrl } });
    catIds[slug] = cat.id;
    for (const l of locales) {
      const name = i18n[l]!.categories[slug];
      if (name) await prisma.categoryTranslation.upsert({ where: { categoryId_locale: { categoryId: cat.id, locale: l } }, create: { categoryId: cat.id, locale: l, name }, update: { name } });
    }
  }

  // ---- hero banners (3 slides, every language)
  // Banner art lives in apps/storefront/public/hero (wide ~3:1 images with the left side left blank for the copy).
  const heroCount = await prisma.banner.count({ where: { placement: "HERO" } });
  if (heroCount === 0) {
    for (let i = 0; i < en.heroSlides.length; i++) {
      const b = await prisma.banner.create({ data: { placement: "HERO", imageUrl: `/hero/hero-${i + 1}.webp`, primaryCtaUrl: "/shop", secondaryCtaUrl: i === 0 ? "/c/women" : i === 1 ? "/c/men" : "/c/fragrances", sortOrder: i } });
      for (const l of locales) {
        const s = i18n[l]!.heroSlides[i];
        if (s) await prisma.bannerTranslation.create({ data: { bannerId: b.id, locale: l, headline: s.headline, subtitle: s.subtitle, primaryCtaLabel: s.shopNow, secondaryCtaLabel: s.explore } });
      }
    }
  }

  // banners seeded earlier still point at the placeholder illustrations: switch those (and only those) to the new art
  for (let i = 0; i < en.heroSlides.length; i++)
    await prisma.banner.updateMany({ where: { placement: "HERO", sortOrder: i, imageUrl: { startsWith: "/demo/hero-" } }, data: { imageUrl: `/hero/hero-${i + 1}.webp` } });

  // ---- brands
  const brandIds: Record<string, string> = {};
  for (const name of new Set(Object.values(CATALOGUE).flatMap((l) => l.map((p) => p.brand)))) {
    const slug = slugify(name);
    brandIds[name] = (await prisma.brand.upsert({ where: { slug }, create: { slug, name }, update: {} })).id;
  }

  // ---- archive the earlier placeholder products (and the demo flash sale that points at them)
  const legacySlugs = LEGACY_TITLES.map(slugify);
  const archived = await prisma.product.updateMany({ where: { slug: { in: legacySlugs }, status: { not: "ARCHIVED" } }, data: { status: "ARCHIVED" } });
  await prisma.flashSale.deleteMany({ where: { slug: "demo-flash-sale", items: { some: { variant: { product: { slug: { in: legacySlugs } } } } } } });

  // ---- products
  const attrs = await prisma.attribute.findMany({ include: { values: true } });
  const sizeAttr = attrs.find((a) => a.code === "size")!;
  const colorAttr = attrs.find((a) => a.code === "color")!;
  const valueId = (attr: typeof sizeAttr, code: string) => {
    const v = attr.values.find((x) => x.code === code);
    if (!v) throw new Error(`attribute value "${code}" is missing from ${attr.code} — run the base seed first`);
    return v.id;
  };
  const flashTargets: string[] = [];
  let created = 0;
  let nth = 0;

  for (const [catSlug, specs] of Object.entries(CATALOGUE)) {
    for (const [n, p] of specs.entries()) {
      nth++;
      const slug = slugify(p.title);
      if (await prisma.product.findUnique({ where: { slug } })) continue;
      const colors = p.colors ?? [null];
      const sizes = p.sizes ?? [null];
      const baseStock = p.stock ?? 12 + ((nth * 7) % 24);
      const product = await prisma.product.create({
        data: {
          slug, styleCode: p.code, brandId: brandIds[p.brand], status: "ACTIVE", publishedAt: new Date(Date.now() - (specs.length - n) * 3_600_000 * 20), isFeatured: !!p.featured,
          translations: { create: [{ locale: "en", title: p.title, shortDescription: p.blurb, description: `${p.blurb}\n\nItem code ${p.code}.` }] },
          categories: { create: [{ categoryId: catIds[catSlug]!, isPrimary: true }] },
          images: { create: p.images.map((file, idx) => ({ storageKey: `catalog/${file}.webp`, url: `/catalog/${file}.webp`, alt: p.title, sortOrder: idx, isPrimary: idx === 0 })) },
        },
      });
      let vi = 0;
      for (const color of colors) for (const size of sizes) {
        const sku = (color && p.skus?.[color]) || `JK-${p.code}${size ? `-${size.toUpperCase()}` : ""}${color && colors.length > 1 ? `-${color.toUpperCase().slice(0, 3)}` : ""}`;
        const stock = baseStock === 0 ? 0 : baseStock + (vi % 5);
        const v = await prisma.productVariant.create({
          data: {
            productId: product.id, sku, price: p.price, sortOrder: vi++, stockOnHand: stock, lowStockThreshold: 3,
            attributeValues: { create: [...(size ? [{ attributeId: sizeAttr.id, attributeValueId: valueId(sizeAttr, size) }] : []), ...(color ? [{ attributeId: colorAttr.id, attributeValueId: valueId(colorAttr, color) }] : [])] },
          },
        });
        if (v.stockOnHand > 0) await prisma.stockMovement.create({ data: { variantId: v.id, type: "RECEIPT", deltaOnHand: v.stockOnHand, onHandAfter: v.stockOnHand, reservedAfter: 0, reason: "Demo seed" } });
        if (p.code === "508786") flashTargets.push(v.id);
      }
      await prisma.product.update({ where: { id: product.id }, data: { minPrice: p.price, maxPrice: p.price } });
      created++;
    }
  }

  // ---- promo code + flash sale + policy page templates
  await prisma.discountCode.upsert({ where: { code: "WELCOME10" }, create: { code: "WELCOME10", description: "10% off your order over $20 (demo)", type: "PERCENTAGE", value: 10, minOrderAmount: 20, maxDiscountAmount: 25 }, update: {} });
  if (flashTargets.length && !(await prisma.flashSale.findUnique({ where: { slug: "demo-flash-sale" } }))) {
    const sale = await prisma.flashSale.create({ data: { slug: "demo-flash-sale", startsAt: new Date(Date.now() - 86_400_000), endsAt: new Date(Date.now() + 30 * 86_400_000), translations: { create: [{ locale: "en", title: "Weekend flash sale" }] } } });
    for (const variantId of flashTargets) await prisma.flashSaleItem.create({ data: { flashSaleId: sale.id, variantId, salePrice: "5.95", quantityLimit: 20 } });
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

  console.log(`   demo catalogue: ${created} new product(s), ${archived.count} earlier placeholder product(s) archived, ${locales.length} language(s) of copy`);
}
