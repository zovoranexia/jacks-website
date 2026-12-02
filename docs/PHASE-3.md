# Phase 3 — Customer storefront

Next.js 15 (App Router) · React 19 · Tailwind 3.4 · next-intl 4 · TanStack Query · Zustand · Lucide
`apps/storefront` — built from the supplied mockup, wired to the Phase 2 API.

## Run it

```powershell
pnpm install
# API + DB must be running (see docs/PHASE-2.md); seed the demo catalogue:
pnpm db:seed                      # reference data + DEMO catalogue (dev only; SEED_DEMO=false to skip)
pnpm --filter @jackstl/storefront dev      # http://localhost:3000
```

| Env var (root `.env`) | Meaning |
|---|---|
| `API_INTERNAL_URL` | Where the Next *server* reaches the API, e.g. `http://localhost:4000/api/v1` |
| `NEXT_PUBLIC_STOREFRONT_URL` | Public site URL (canonical/hreflang/sitemap) |
| `TRUST_PROXY=true` | Set on the API so rate limits/audit logs see real client IPs behind the storefront proxy |

Browsers never talk to the API directly: `next.config.ts` proxies `/api/v1/*` to it. That means **no CORS**, and the
httpOnly refresh cookie belongs to the storefront's own origin.

> If port 3000 is taken on your machine, run `pnpm --filter @jackstl/storefront exec next dev -p 3100`.

| Check | Command |
|---|---|
| Unit tests + i18n guards | `pnpm --filter @jackstl/storefront test` |
| Typecheck / production build | `pnpm --filter @jackstl/storefront typecheck` · `… build` |
| Translation structure only | `pnpm --filter @jackstl/storefront i18n:check` |

## Pages

`/` home · `/shop` (+`?q=` search) · `/c/[slug]` · `/p/[slug]` · `/cart` · `/checkout` · `/order/[number]` · `/track-order` ·
`/login` `/register` `/forgot-password` `/reset-password` · `/account` (+ `orders`, `addresses`, `rewards`, `profile`) ·
`/rewards` · `/store-locator` · `/page/[slug]` (CMS pages) · localized 404/error · `robots.txt` · `sitemap.xml` (hreflang for all 11 languages)

English has no URL prefix (`/shop`); every other language does (`/th/shop`, `/tet/shop`). The visitor's choice is remembered in a cookie.

## How it maps to the mockup

| Mockup | Implementation |
|---|---|
| Black announcement bar + language switcher | `AnnouncementBar` — text from the CMS (translated), switcher lists the languages the API reports as active |
| Sticky header: green logo tile, nav, search, cart badge, account | `Header` — nav is built from the live category tree; **JACK'S REWARDS** green, **STORE LOCATOR** |
| Split hero carousel, dual CTAs | `Hero` — CMS banners (any language), built-in translated slides as fallback; pauses on hover/focus; respects reduced-motion |
| Popular Categories (4 cards) | `CategoryGrid` — categories flagged *featured* in the CMS, labels from messages |
| Jack's Rewards Club card + JOIN NOW | `RewardsPromo` — CSS-drawn card; for signed-in members it shows their real member number, points and value |
| Trust strip | `TrustStrip` |

Deliberate deviations (all for accessibility/robustness, not taste):

* **Green text on white** (`JACK'S REWARDS`, links) uses `#4E7A00`, not `#9AC92B` — the brand green on white is only ~2:1 contrast. Green *fills* keep the exact brand colours with dark text.
* **Inline nav appears from 1280px**; below that a hamburger drawer is used. Measured at 1280px in English, Vietnamese, Tagalog, Portuguese, Tetum, Indonesian, Malay and Lao (the Latin-script languages have the longest labels; Malay is the widest): all fit with the nav at 12px, whereas Tagalog/Portuguese/Malay overflowed at 13px with an inline search box. Thai, Khmer and Burmese labels are visibly shorter and were inspected by eye rather than measured.
* **Imagery is placeholder art.** There is no photography in the repo, so hero/category/product images are generated illustrations (`scripts/gen-demo-art.mjs` → `public/demo`). Real photos are uploaded through the Backoffice/CMS (Phase 4) and replace them with no code change.

## Internationalisation

* **11 languages**: `en` (default) `tet pt id ms tl vi th my km lo`. Non-Latin scripts load Noto Sans Thai / Myanmar / Khmer / Lao through `next/font`
  (subsetted — a visitor only downloads the script they use) with extra line-height for stacked diacritics, and all-caps styling is switched off for scripts without case.
* **Missing translation never breaks a page**: messages fall back per key to English (`src/i18n/request.ts`); catalogue content falls back to English in the API.
* **USD only, Dili time only**: money renders `$12.50`; dates/times are always `Asia/Dili` (UTC+9) whatever the visitor's own zone, formatted in the visitor's language.
* **Adding or changing text**: add the key to `messages/en.json`, use it via `useTranslations`/`getTranslations`, then add it to the other ten files.
  `pnpm … test` fails if a language is missing a key, has a different `{placeholder}`, or the code references a key that doesn't exist.
* **Native-speaker review is still needed** — see [TRANSLATION-REVIEW.md](TRANSLATION-REVIEW.md).

## Checkout & payment UX

* One page: contact → pickup/delivery (live fee per municipality, free-over threshold, ETA) → payment → promo + Rewards points → notes; the summary is priced by the **API** on every change, so the browser never computes money.
* Wallet numbers are checked per provider (Mosan 75/76, T-Pay 77/78) before submit; the API re-validates.
* Double-submit safe: one `Idempotency-Key` per checkout session.
* **Order page** is the single place for everything after purchase: BNCTL details with copy buttons + slip upload (type/size checked client-side, magic-bytes checked server-side), Mosan/T-Pay instructions or the MOCK QR + transaction-ID form, pay-another-way, cancel, pickup code, progress timeline. It **refreshes itself** while payment is pending, so approval by Finance (or a webhook) shows up without a reload.
* **Guests** get a signed order token stored in this browser (`localStorage`) and can recover any order on `/track-order` with order number + email.

## Verified

* Production `next build` succeeds (≈143 kB first-load JS per page); strict TypeScript clean.
* 15 unit tests + 2 i18n guards (all 11 languages × 470 strings; 365 code-referenced keys).
* API regression: 26 e2e scenarios + 28 unit tests still green.
* **Driven in a real browser** against the live API/DB: home → product → variant selection → cart drawer → guest checkout (BNCTL) → slip upload → Finance approval from the API → order page flipped to *Payment confirmed* on its own; register → session restored from refresh cookie after reload → Mosan MOCK checkout → *Payment confirmed* → 39 Rewards points credited.
* Layout measured (no horizontal overflow) at phone width on shop, product, checkout, store locator, rewards; header nav fit measured at 1280px in 8 languages; Thai, Khmer and Burmese pages rendered and inspected.

## Known limitations

1. **No automated browser test suite yet** (the flows above were driven manually). A Playwright suite is the natural next step before launch.
2. **Not exercised in the UI**: T-Pay (identical code path to Mosan), the live Mosan/T-Pay modes (no credentials/spec yet), the forgot-password email (log driver in dev), editing/deleting addresses, and the Lao/Vietnamese/Tagalog/Indonesian/Malay pages were only checked for fit, not read through.
3. **CMS pages render as plain text** (never HTML) until the Backoffice adds a safe rich-text editor.
4. **Email verification** is not enforced (accounts are usable immediately).
5. Catalogue **search is substring-based** (title, brand, SKU); fuzzy/typo-tolerant search can use the `pg_trgm` index already created.
6. The demo catalogue, fees, store hours and tier thresholds are **seed defaults** to be replaced with real data.
