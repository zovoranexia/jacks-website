# Phase 2 — Backend API

NestJS 11 · REST under `/api/v1` · Swagger at `/api/docs` (dev) · Prisma 7 + PostgreSQL · Redis · USD · `Asia/Dili`

## Run it

```powershell
pnpm install
copy .env.example .env            # then set DATABASE_URL, REDIS_URL, JWT_*_SECRET (see comments inside)
pnpm --filter @jackstl/database exec prisma migrate deploy
pnpm db:seed                      # languages, municipalities, Timor Plaza, tiers, gateways, super admin
pnpm --filter @jackstl/shared build
pnpm --filter @jackstl/database build
pnpm --filter @jackstl/api build
pnpm --filter @jackstl/api start  # or: pnpm --filter @jackstl/api dev
```

Needs Postgres 15+ (developed against 17) and, optionally, Redis. Redis is an accelerator, not a dependency: if it's down the API
keeps serving (no caching, rate limiter fails open) and `/health` reports it as degraded.
Set `STORAGE_DRIVER=local` to avoid running MinIO during development.

| Check | Command |
|---|---|
| Unit tests (no infrastructure) | `pnpm --filter @jackstl/shared test` · `pnpm --filter @jackstl/api test` |
| End-to-end (needs the API running on a seeded DB) | `pnpm --filter @jackstl/api test:e2e` |

The e2e suite drives the real HTTP API and Postgres: 26 scenarios, including the oversell race,
signed webhooks, slip approval, idempotency, the order-expiry cron, and DB-level tamper protection.

## What's in the API (86 paths / 102 operations)

| Area | Highlights |
|---|---|
| **Auth** | register / login / refresh / logout / forgot / reset / change password. Access JWT (15 min) + opaque rotating refresh token (httpOnly cookie *or* body), reuse detection revokes the whole token family, 5-strike lockout, bcrypt with HMAC pepper, timing-equalised login |
| **RBAC** | global `JwtAuthGuard` → `RolesGuard`; `@Roles()` per controller/route; any `/admin/*` route **without** a role policy is denied by default. Roles: `SUPER_ADMIN`, `STORE_MANAGER`, `FINANCE_STAFF`, `FULFILLMENT_STAFF`, `CUSTOMER` |
| **Catalog** | category tree, brands, size/colour dictionaries, product list (category incl. descendants · brand · size · colour · price · text search · in-stock · sort · pagination), product detail with variants and live stock, facets endpoint. Admin CRUD for all of it incl. translations (all 11 languages, `en` mandatory), variants, image upload |
| **i18n** | `?locale=` → `x-locale` → `Accept-Language`; every translated field falls back **exact → `en` → first available** |
| **Inventory** | `onHand` / `reserved` per variant, atomic guarded SQL updates, append-only `stock_movements` ledger, low-stock report, stock-take adjustments |
| **Cart** | account carts + guest carts (`x-cart-token`), merge on login, always re-priced from the live catalog |
| **Pricing** | one engine for cart / quote / order: flash-sale prices, promo codes (percentage / fixed / free shipping, limits, windows), rewards redemption, per-municipality delivery fee + free-shipping threshold |
| **Checkout & orders** | transactional placement (reserve stock + create order + payment + counters, all-or-nothing), `Idempotency-Key`, guest order tokens, guest tracking, customer cancel, pay-again / switch method, pickup codes, admin queue with Dili-date filters, state machine for pickup vs delivery |
| **Rewards** | member number (`JR-######`), earn on PAID, redeem at checkout, reversal on cancel, tiers with multipliers, history, admin adjust |
| **Payments** | `PaymentGatewayInterface` + `BnctlBankTransferAdapter`, `MosanPaymentAdapter`, `TPayPaymentAdapter` (below) |
| **Backoffice payments** | BNCTL slip queue (signed preview URL, order totals side-by-side, flags for amount mismatch / reused slip), approve / reject with note, manual verification, refunds, webhook log viewer, gateway mode switching, bank-account settings |
| **Storefront content** | `/config` (languages, municipalities + fees, payment methods, rewards rules, pickup store) and `/cms/home` (announcement bar, hero banners, featured categories) |
| **Ops** | audit trail on every privileged action, request ids, uniform error envelope, health/readiness, cron jobs (expire unpaid orders, reconcile payments, purge guest carts) |

## Payments

```
checkout ──► Order(PENDING) + Payment(PENDING) + stock RESERVED         (one DB transaction)
          └─► gateway.initiate()                                        (after commit, never inside the tx)

BNCTL   customer pays by bank ─► uploads slip ─► Payment AWAITING_VERIFICATION ─► Finance approve/reject
Mosan / customer approves on wallet ─► signed webhook ─┐
T-Pay   (or poller / "I've paid" button)               ├─► PaymentsService.transition()  ← the ONLY place status changes
                                                       └─► PAID: order PAID · reservation → sale · points earned
```

* **One state machine** (`PaymentsService.transition`): row-locks the payment, validates the transition, appends a
  `payment_events` row, mirrors status onto the order, runs order side effects — webhook, poller and admin can race safely.
* **Webhooks**: verified over the *exact raw bytes* (HMAC-SHA256, constant-time compare, timestamp tolerance against replay),
  persisted **before** processing, deduplicated by provider event id (only signature-valid events may claim an id),
  idempotent end-to-end, always answered fast. Unknown references are acknowledged so providers stop retrying.
* **Amount mismatch** never credits an order — it's parked as `AWAITING_VERIFICATION` for Finance.
* **Payment after cancellation** (e.g. a late callback) marks the payment PAID, keeps the order CANCELLED and flags it
  `needsRefund` in the admin list.
* **Modes** per method: `MANUAL` (bank) · `MOCK` · `SANDBOX` · `LIVE`. Admin can switch from Settings; `SANDBOX`/`LIVE`
  are refused unless credentials exist in the server environment. Secrets live **only** in env vars, never in the DB.
* **MOCK** = QR payload + typed transaction id. Auto-approves in development; **forced off in production**, where the
  typed id goes to Finance for manual verification — so mock mode can't be abused as a free-order button.

> ⚠ **Mosan and T-Pay merchant API specs are not public**, so the live wire format (paths, JSON field names, signature
> scheme) in `adapters/mobile-money.adapter.ts` is an assumption following the usual initiate → callback → poll shape.
> It is isolated to that file; align it with the real merchant documentation when onboarding completes (the 20 adapter
> unit tests document the current contract). Until then both default to `MOCK`.

## Money, time and consistency rules (enforced, not just documented)

* **Money** is `DECIMAL(12,2)` / `Prisma.Decimal` end-to-end; API sends strings (`"29.90"`). Rounding is half-up to cents.
  Rewards: earn rounds **down**, redemption value rounds **down**, points-needed rounds **up** — value is never over-granted.
* **Time**: UTC in the database. `orders.businessDate` and `payments.businessDate` hold the **Dili calendar date**; admin
  date filters use it. Order numbers embed the Dili date. Promo windows are absolute instants; store hours are Dili wall-clock.
* **No overselling**: stock is reserved with a single guarded `UPDATE … WHERE onHand − reserved ≥ qty`; a DB CHECK is the
  final backstop. Tested with 6 simultaneous checkouts for the last unit → exactly one wins.
* **Append-only** ledgers (`audit_logs`, `stock_movements`, `payment_events`, `reward_transactions`, `order_status_history`)
  are protected by DB triggers; the e2e suite proves UPDATE/DELETE are rejected.
* Stock ledger reconciles: Σ movements = on-hand/reserved, and every PAID payment equals its order total (asserted in e2e).

## Security notes

Helmet · CORS allow-list · global validation (`whitelist` + `forbidNonWhitelisted`) · Redis rate limits (global, auth,
checkout, slip upload, order tracking) · uploads sniffed by magic bytes (never the client MIME) with size caps ·
bank slips in a **private** bucket served by short-lived signed URLs · guest orders accessed with signed order-scoped
tokens, `404` (not `403`) on denial so numbers can't be probed · account-existence not revealed on login / reset ·
production boot **refuses** weak secrets / insecure cookies / half-configured gateways.

## Decisions & limitations to know about

1. **Access tokens are not revocable** within their 15-minute life: a role change or deactivation revokes refresh tokens
   immediately but an already-issued access token works until it expires.
2. **Refunds are recorded, not executed.** Finance sends the money back via bank / wallet outside the system, then logs it
   (`POST /admin/payments/:id/refund`) so the books and `REFUNDED` status stay correct. No gateway refund API is called.
3. **Email** is a `log` driver by default (prints to the API log); set `MAIL_DRIVER=smtp` + `SMTP_*` for real delivery.
   Templates are plain text in English for now.
4. **CMS / promotions / flash-sale / analytics admin endpoints are Phase 4.** The data model and the read paths exist
   (storefront already consumes banners, announcements, flash prices, promo codes); the Backoffice CRUD arrives with the admin UI.
5. **Redis cart mirroring** was not needed: carts persist in Postgres (works without Redis); Redis caches catalog,
   settings, gateway config and runs the rate limiter / cron de-duplication.
6. **Cron on several instances** is de-duplicated with a Redis fixed-window counter; every job is also idempotent, so a
   double run is harmless.
7. A **locked** account answers `ACCOUNT_LOCKED` even for the right password, which reveals that the email exists. Standard
   tradeoff for brute-force protection; unknown emails and wrong passwords return the same generic message.
8. Seed values for delivery fees, store hours and tiers are **defaults to edit**, not business facts.
