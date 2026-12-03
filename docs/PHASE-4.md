# Phase 4 — Admin backoffice

`apps/admin` (Next.js 15, port **3002**) + the `/admin/*` part of `apps/api`. English-only UI for staff; the *content* it edits
(products, banners, announcements, pages, store info, tiers, flash sales) is multilingual through 11-language tabs
(English required, other languages optional and fall back to English on the storefront).

## Running it

```bash
pnpm --filter @jackstl/api dev            # API (see .env API_PORT)
pnpm --filter @jackstl/admin dev          # http://localhost:3002
```

The backoffice proxies `/api/v1/*` to `API_INTERNAL_URL` (same origin → no CORS). It sends `x-client-app: admin`, so the API
sets a **separate refresh cookie (`jtl_admin_rt`)** — signing in to the backoffice never logs a shopper out of the storefront
and vice-versa, and customer accounts cannot sign in here (staff only). Static demo images (`/demo/*.svg`) are resolved against
`NEXT_PUBLIC_STOREFRONT_URL`.

## Roles

| | Super Admin | Store Manager | Finance | Fulfilment |
|---|:-:|:-:|:-:|:-:|
| Dashboard | ✅ | ✅ | ✅ | ✅ (work queues) |
| Orders – view / move through statuses | ✅ | ✅ | view | ✅ |
| Cancel a **paid** order | ✅ | ✅ | – | – |
| Slip queue, approve/reject, refunds, webhook logs | ✅ | view | ✅ | – |
| Payment settings (bank account, gateway modes) | ✅ edit | – | view | – |
| Payments page (view) | ✅ | ✅ | ✅ | – |
| Catalog, marketing, CMS, delivery fees | ✅ | ✅ | – | – |
| Inventory (view / adjust stock) | ✅ | ✅ | – | ✅ |
| Reward rules, language switches | ✅ edit | view | – | – |
| Users, audit log | ✅ | – | – | – |

The sidebar hides what a role can't use (`src/lib/nav.ts`), but the **API is the enforcer** (`@Roles` on every controller);
hiding is convenience only.

## Screens

- **Dashboard** — revenue, orders, AOV, items, refunds, new customers for Today / 7 d / 30 d / month / last month / custom;
  revenue by day or month, orders by status, payment methods, fulfilment split, top products, and an "attention" list
  (slips to verify, orders to pack, ready for pickup, awaiting payment, refunds due, webhook failures, low stock).
  All day/month buckets follow **Dili time (UTC+9)**; money is USD and never summed as floats.
- **Orders** — URL-synced filters (status, payment, method, fulfilment, Dili dates, search by number / customer / phone /
  pickup code). Detail: items, payments + slips, timeline (incl. internal entries), status buttons (only legal next steps),
  *Mark shipped* (carrier + tracking), cancel-with-reason (warns when paid → "refund due"), internal note, pickup code.
- **Payments** — tabs: **BNCTL slip queue** (slip image/PDF beside what the order must have received, flags for amount
  mismatch and re-used slips, approve with optional note / reject with required reason; auto-refresh every 30 s),
  **mobile money awaiting verification**, **all payments** (with history + refunds), **webhook logs** (Mosan / T-Pay deliveries,
  signature validity, raw body).
- **Catalog** — products (translations, categories, brand, attributes, variants, images, status), categories (tree), brands,
  **inventory** (low-stock report, adjust with reason, movement history).
- **Marketing** — discount codes, flash sales (reprice the storefront while live), Rewards Club (tiers, earn/redeem rules, members).
- **Storefront** — announcement bar, hero banners, store details + weekly hours (store locator / pickup), CMS pages (`/page/<slug>`; the Rewards Club terms are the page `loyalty`, shown at `/loyalty`).
- **Settings** — Payments & bank (BNCTL account, gateway enable/mode; LIVE/SANDBOX refused without server credentials),
  delivery fees per municipality, active languages.
- **Users** (staff + customers) and **Audit log** (who, when in Dili time, what changed; secrets are never logged).

## API additions (`apps/api/src/admin`)

`analytics.module.ts` (overview / queues / audit), `promotions.module.ts` (discount codes, flash sales, variant search),
`settings-admin.module.ts` (tiers, reward rules, accounts, languages, shipping), `content.module.ts` (uploads, banners,
announcements, store locations + hours, CMS pages). 17 end-to-end tests in `apps/api/test/backoffice.e2e.test.ts`
(RBAC matrix, Dili-day revenue, partial PATCH updates, flash-sale repricing, …).

## Verified

`tsc` clean, `next build` OK (24 routes), 17 + earlier API e2e tests pass. In the browser (local build): staff sign-in,
dashboard with live data, orders list/detail, slip upload → queue → **approve** → order PAID → *Start packing*, webhook log
viewer, payment settings, inventory, store & hours, users, audit log (the actions above appear in it).

## Known API limitations (surfaced in the UI, candidates for a later pass)

- Translations can only be added/edited, not removed (blanking a language keeps the old text) — banners, announcements,
  tiers, flash sales, store, pages, products.
- `styleCode` and a variant's `weightGrams` can't be cleared once set; banner *placement* can't change after creation.
- `DELETE /admin/products/:id` soft-deletes (hidden from the list); to "archive" and keep it listed, change its status.
- Category PATCH doesn't reject parent cycles (UI hides self/descendants); `POST …/variants` doesn't re-check
  `compareAtPrice ≥ price` (UI does).
- Staff list fetches the four roles separately and pages client-side (no "all staff" filter yet).
- Flash-sale items saved earlier show only SKU and regular price in the editor.

## Next — Phase 5

Docker Compose (api, storefront, admin, Postgres, Redis, S3/MinIO, Mailpit), Dockerfiles, full seed (municipalities, sample
catalogue), deployment guide.
