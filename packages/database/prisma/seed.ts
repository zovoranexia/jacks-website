/**
 * Seed (idempotent — safe to re-run).
 *
 *   pnpm db:seed
 *
 * ALWAYS (including production): 11 ASEAN languages · 14 municipalities + delivery fees · Timor Plaza store + hours ·
 *        Rewards Club tiers · payment gateway rows · BNCTL bank account placeholder ·
 *        default announcement + translated copy · size/colour attribute dictionaries ·
 *        the Rewards Club terms page (CMS slug "loyalty", text in seed-data/loyalty.en.md, shown at /loyalty).
 * NON-PRODUCTION only: demo catalogue (seed-demo.ts, skip with SEED_DEMO=false), a SUPER_ADMIN and one demo
 *        account per staff role. In production create the first admin with `pnpm admin:create` (create-admin.ts).
 * Re-running restores the shipped translated copy of the announcement bar / tier names / store text, but never
 * overwrites delivery fees, store hours, bank details or tier thresholds that were edited in the Backoffice.
 * All fee/hour/tier numbers are sensible DEFAULTS meant to be edited in the Backoffice.
 */
import { config as loadEnv } from "dotenv";
import bcrypt from "bcryptjs";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { LOCALES, MUNICIPALITIES, STORE_CODE } from "@jackstl/shared";
import { createPrismaClient } from "../src/index";
import { loadI18n, seedDemo } from "./seed-demo";

loadEnv({ path: "../../.env" });

const prisma = createPrismaClient();

const TIMOR_PLAZA_ADDRESS = "Timor Plaza (Dili Central Mall), CBD 10, Level 1 (101–103), Dili, Timor-Leste";
const OLD_TIMOR_PLAZA_ADDRESS = "Timor Plaza, Dili, Timor-Leste"; // the first seed's wording — replaced only while still untouched

/** Mirrors AuthService.hashPassword (HMAC pre-hash with the server pepper, then bcrypt). */
const hashPassword = (password: string) =>
  bcrypt.hash(createHmac("sha256", process.env.AUTH_PASSWORD_PEPPER || "dev-pepper").update(password).digest("base64"), Number(process.env.AUTH_BCRYPT_COST ?? 12));

/** [code, fee USD, free-shipping threshold, min days, max days] — defaults only */
const DELIVERY: Record<string, [string, string | null, number, number]> = {
  DIL: ["2.00", "50.00", 1, 2],
  ATA: ["6.00", null, 3, 6],
  LIQ: ["4.00", "75.00", 1, 3],
  AIL: ["4.00", "75.00", 1, 3],
  ERM: ["5.00", "75.00", 2, 4],
  MAT: ["5.00", "75.00", 2, 4],
  BAU: ["6.00", "100.00", 2, 4],
  MAF: ["6.00", "100.00", 2, 4],
  AIN: ["6.00", "100.00", 2, 5],
  BOB: ["7.00", "100.00", 3, 5],
  VIQ: ["7.00", "100.00", 3, 5],
  LAU: ["8.00", "120.00", 3, 6],
  COV: ["8.00", "120.00", 3, 6],
  OEC: ["12.00", null, 5, 10],
};

async function main() {
  // ---- languages
  for (const [i, l] of LOCALES.entries())
    await prisma.language.upsert({
      where: { code: l.code },
      create: { code: l.code, englishName: l.englishName, nativeName: l.nativeName, fontFamily: l.fontFamily, isDefault: l.code === "en", sortOrder: i },
      update: { englishName: l.englishName, nativeName: l.nativeName, fontFamily: l.fontFamily, sortOrder: i },
    });

  // ---- municipalities + shipping
  for (const [i, m] of MUNICIPALITIES.entries()) {
    const muni = await prisma.municipality.upsert({ where: { code: m.code }, create: { code: m.code, name: m.name, sortOrder: i }, update: { name: m.name, sortOrder: i } });
    const [fee, threshold, dMin, dMax] = DELIVERY[m.code]!;
    await prisma.shippingRate.upsert({
      where: { municipalityId: muni.id },
      create: { municipalityId: muni.id, fee, freeShippingThreshold: threshold, estimatedDaysMin: dMin, estimatedDaysMax: dMax },
      update: {}, // never overwrite fees an admin has edited
    });
  }

  // ---- Timor Plaza store
  const dili = await prisma.municipality.findUniqueOrThrow({ where: { code: "DIL" } });
  const store = await prisma.storeLocation.upsert({
    where: { code: STORE_CODE },
    create: {
      code: STORE_CODE, name: "Jack's of Timor-Leste — Timor Plaza", addressLine: TIMOR_PLAZA_ADDRESS, municipalityId: dili.id,
      latitude: "-8.558800", longitude: "125.573600", isPickupPoint: true, mapUrl: "https://maps.google.com/?q=Timor+Plaza+Dili",
    },
    update: {},
  });
  await prisma.storeLocationTranslation.upsert({
    where: { storeLocationId_locale: { storeLocationId: store.id, locale: "en" } },
    create: { storeLocationId: store.id, locale: "en", description: "Timor-Leste's first and most incredible department store.", pickupNotes: "Bring your pickup code and a photo ID to the Jack's customer service desk." },
    update: {},
  });
  await prisma.storeLocation.updateMany({ where: { code: STORE_CODE, addressLine: OLD_TIMOR_PLAZA_ADDRESS }, data: { addressLine: TIMOR_PLAZA_ADDRESS } });

  // ---- the other Dili branches (addresses as given by the client). Opening hours, phone numbers and coordinates are
  // not known yet, so none are invented: add them in Backoffice → Store & hours (the locator shows "hours to be
  // confirmed" until then). They are not pickup points — online orders are collected at Timor Plaza — until the
  // client says otherwise (switch it on in Backoffice).
  const branches = [
    {
      code: "PANTAI-KELAPA", name: "Jack's of Timor-Leste — Pantai Kelapa", addressLine: "Seaview Plaza, Pantai Kelapa, Dili, Timor-Leste",
      mapUrl: `https://maps.google.com/?q=${encodeURIComponent("Seaview Plaza, Pantai Kelapa, Dili")}`, sortOrder: 1,
    },
    { code: "AUDIAN", name: "Jack's of Timor-Leste — Audian", addressLine: "Audian area (Gricenfor / Old Jacinto), Dili, Timor-Leste", mapUrl: null, sortOrder: 2 },
  ];
  for (const b of branches)
    await prisma.storeLocation.upsert({ where: { code: b.code }, create: { ...b, municipalityId: dili.id, isPickupPoint: false }, update: {} });

  for (let d = 0; d < 7; d++)
    await prisma.storeHours.upsert({
      where: { storeLocationId_dayOfWeek: { storeLocationId: store.id, dayOfWeek: d } },
      create: { storeLocationId: store.id, dayOfWeek: d, opensAt: "09:00", closesAt: "21:00", isClosed: false },
      update: {},
    });

  // ---- Rewards Club tiers
  const tiers: [string, number, string, Record<string, [string, string]>][] = [
    ["MEMBER", 0, "1.00", { en: ["Member", "Earn 1 point for every $1 you spend."] }],
    ["SILVER", 1000, "1.25", { en: ["Silver", "Earn 25% more points on every purchase."] }],
    ["GOLD", 5000, "1.50", { en: ["Gold", "Earn 50% more points and enjoy early access to sales."] }],
  ];
  for (const [i, [code, min, mult, tr]] of tiers.entries()) {
    const tier = await prisma.rewardTier.upsert({ where: { code }, create: { code, minLifetimePoints: min, earnMultiplier: mult, sortOrder: i }, update: {} });
    for (const [locale, [name, description]] of Object.entries(tr))
      await prisma.rewardTierTranslation.upsert({ where: { tierId_locale: { tierId: tier.id, locale } }, create: { tierId: tier.id, locale, name, description }, update: {} });
  }

  // ---- payment gateways (modes can be flipped in Admin > Settings; secrets stay in env)
  const gateways = [
    { method: "BANK_TRANSFER_BNCTL", displayName: "Bank transfer (BNCTL)", mode: "MANUAL", sortOrder: 0 },
    { method: "MOSAN", displayName: "Mosan (Telemor)", mode: "MOCK", sortOrder: 1 },
    { method: "TPAY", displayName: "T-Pay (Timor Telecom)", mode: "MOCK", sortOrder: 2 },
  ] as const;
  for (const g of gateways)
    await prisma.paymentGatewayConfig.upsert({ where: { method: g.method }, create: { ...g, isEnabled: true }, update: {} });

  if (!(await prisma.bankAccount.count()))
    await prisma.bankAccount.create({
      data: {
        bankCode: "BNCTL", bankName: "Banco Nacional de Comércio de Timor-Leste (BNCTL)", accountName: "Jack's of Timor-Leste",
        accountNumber: "0000000000", instructions: "Use your order reference as the transfer description, then upload your slip.",
      },
    });

  // ---- announcement bar (the exact copy from the design)
  if (!(await prisma.announcement.count())) {
    const a = await prisma.announcement.create({ data: { sortOrder: 0 } });
    await prisma.announcementTranslation.create({ data: { announcementId: a.id, locale: "en", text: "WELCOME TO TIMOR-LESTE'S FIRST & MOST INCREDIBLE DEPARTMENT STORE • TIMOR PLAZA, DILI" } });
  }

  // ---- attribute dictionaries
  const dict: { code: string; type: "SIZE" | "COLOR"; name: string; values: [string, string, string?][] }[] = [
    {
      // letter sizes, then the numeric ones on the posters/labels: 8–18 (dresses, tops), 28–38 (waist) and 39–41 (shoes)
      code: "size", type: "SIZE", name: "Size",
      values: [...["xs", "s", "m", "l", "xl", "xxl"], ...[8, 10, 12, 14, 16, 18].map(String), ...Array.from({ length: 14 }, (_, i) => String(28 + i))].map((v) => [v, v.toUpperCase()] as [string, string]),
    },
    {
      code: "color", type: "COLOR", name: "Colour",
      values: [["black", "Black", "#111111"], ["white", "White", "#FFFFFF"], ["navy", "Navy", "#1F2A44"], ["olive", "Olive", "#6B7A3A"], ["red", "Red", "#C62828"], ["blue", "Blue", "#1E63B5"], ["grey", "Grey", "#9AA0A6"], ["beige", "Beige", "#D9C7A3"], ["pink", "Pink", "#E88FB0"], ["gold", "Gold", "#C9A227"], ["silver", "Silver", "#C0C0C0"], ["green", "Green", "#3C8D40"], ["purple", "Purple", "#6A3FA0"], ["brown", "Brown", "#6B4A2B"], ["teal", "Teal", "#1F9E9E"]],
    },
  ];
  for (const [ai, a] of dict.entries()) {
    const attr = await prisma.attribute.upsert({ where: { code: a.code }, create: { code: a.code, type: a.type, sortOrder: ai }, update: {} });
    await prisma.attributeTranslation.upsert({ where: { attributeId_locale: { attributeId: attr.id, locale: "en" } }, create: { attributeId: attr.id, locale: "en", name: a.name }, update: {} });
    for (const [vi, [code, label, hex]] of a.values.entries()) {
      const v = await prisma.attributeValue.upsert({ where: { attributeId_code: { attributeId: attr.id, code } }, create: { attributeId: attr.id, code, hex, sortOrder: vi }, update: {} });
      await prisma.attributeValueTranslation.upsert({ where: { attributeValueId_locale: { attributeValueId: v.id, locale: "en" } }, create: { attributeValueId: v.id, locale: "en", label }, update: {} });
    }
  }

  // ---- translated reference copy (announcement bar, Rewards tiers, store text) in every available language
  const i18n = loadI18n();
  const announcement = await prisma.announcement.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  for (const [locale, c] of Object.entries(i18n)) {
    await prisma.announcementTranslation.upsert({ where: { announcementId_locale: { announcementId: announcement.id, locale } }, create: { announcementId: announcement.id, locale, text: c.announcement }, update: { text: c.announcement } });
    await prisma.storeLocationTranslation.upsert({ where: { storeLocationId_locale: { storeLocationId: store.id, locale } }, create: { storeLocationId: store.id, locale, description: c.store.description, pickupNotes: c.store.pickupNotes }, update: { description: c.store.description, pickupNotes: c.store.pickupNotes } });
    for (const [code, tr] of Object.entries(c.tiers)) {
      const tier = await prisma.rewardTier.findUnique({ where: { code } });
      if (tier) await prisma.rewardTierTranslation.upsert({ where: { tierId_locale: { tierId: tier.id, locale } }, create: { tierId: tier.id, locale, name: tr.name, description: tr.description }, update: { name: tr.name, description: tr.description } });
    }
  }

  // ---- Rewards Club terms: the programme's official terms and points table, shown at /loyalty.
  // Edited afterwards in Backoffice → Pages (slug "loyalty"), so a re-seed never overwrites an edit.
  const loyalty = await prisma.cmsPage.upsert({ where: { slug: "loyalty" }, create: { slug: "loyalty", isPublished: true }, update: {} });
  await prisma.cmsPageTranslation.upsert({
    where: { pageId_locale: { pageId: loyalty.id, locale: "en" } },
    create: {
      pageId: loyalty.id, locale: "en", title: "Rewards Club Terms & Conditions",
      body: fs.readFileSync(path.resolve(__dirname, "seed-data/loyalty.en.md"), "utf8").replace(/\r\n/g, "\n").trim(),
      seoDescription: "How the Jack's of Timor-Leste Rewards Club works: eligibility, earning points, redeeming them, replacement cards and our terms.",
    },
    update: {},
  });

  // ---- demo catalogue (never in production; opt out with SEED_DEMO=false)
  if (process.env.NODE_ENV !== "production" && process.env.SEED_DEMO !== "false") await seedDemo(prisma);

  // ---- super admin (dev/staging only; production admins are created by a deliberate, separate step)
  if (process.env.NODE_ENV !== "production") {
    const email = (process.env.SEED_SUPER_ADMIN_EMAIL ?? "admin@jackstl.com").toLowerCase();
    const password = process.env.SEED_SUPER_ADMIN_PASSWORD ?? "ChangeMe!Dev1";
    await prisma.user.upsert({
      where: { email },
      create: { email, passwordHash: await hashPassword(password), firstName: "Jack's", lastName: "Admin", role: "SUPER_ADMIN", emailVerifiedAt: new Date() },
      update: {},
    });
    console.log(`   super admin: ${email}`);

    // One account per remaining role so every Backoffice menu/permission can be tried (same dev password).
    const passwordHash = await hashPassword(password);
    const staff: [string, string, string, "STORE_MANAGER" | "FINANCE_STAFF" | "FULFILLMENT_STAFF"][] = [
      ["manager@jackstl.test", "Mia", "Manager", "STORE_MANAGER"],
      ["finance@jackstl.test", "Felix", "Finance", "FINANCE_STAFF"],
      ["fulfilment@jackstl.test", "Fatima", "Fulfilment", "FULFILLMENT_STAFF"],
    ];
    for (const [staffEmail, firstName, lastName, role] of staff)
      await prisma.user.upsert({ where: { email: staffEmail }, create: { email: staffEmail, passwordHash, firstName, lastName, role, emailVerifiedAt: new Date() }, update: {} });
    console.log(`   demo staff: ${staff.map((s) => s[0]).join(", ")}`);
  }
  console.log("✔ reference data seeded");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
