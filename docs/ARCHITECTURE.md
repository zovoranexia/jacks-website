# Jack's of Timor-Leste — System Architecture (Phase 1)

Store: Timor Plaza, Dili · Domain: `jackstl.com` · Currency: **USD only** · Timezone: **Asia/Dili (UTC+9)**

## 1. System overview

```mermaid
flowchart LR
  subgraph Clients
    C[Customer browser / mobile]
    A[Staff browser]
  end

  subgraph Edge["Reverse proxy / CDN (TLS)"]
    P[Caddy or Nginx]
  end

  subgraph Apps["Next.js apps"]
    SF["apps/storefront<br/>:3000<br/>App Router · next-intl · Tailwind<br/>TanStack Query · Zustand"]
    AD["apps/admin<br/>:3002<br/>Shadcn/UI · Recharts"]
  end

  subgraph API["apps/api (NestJS) :4000"]
    direction TB
    AUTH[Auth + RBAC<br/>JWT access/refresh]
    CAT[Catalog / i18n]
    ORD[Cart · Orders · Inventory]
    RWD[Rewards · Promotions]
    PAY[Payments module<br/>PaymentGatewayInterface]
    CMS[CMS · Settings]
    WH[Webhook controller]
    JOB[Jobs: expire orders,<br/>poll payments, low-stock]
  end

  subgraph Adapters["Payment adapters"]
    BN[BnctlBankTransferAdapter<br/>manual verification]
    MO[MosanPaymentAdapter<br/>live · sandbox · mock]
    TP[TPayPaymentAdapter<br/>live · sandbox · mock]
  end

  PG[(PostgreSQL<br/>Prisma)]
  RD[(Redis<br/>cache · rate limit · cart sync)]
  S3[(S3 / MinIO / R2<br/>public + private buckets)]
  EXT1[Mosan API<br/>Telemor]
  EXT2[T-Pay API<br/>Timor Telecom]

  C --> P --> SF
  A --> P --> AD
  SF -->|REST /api/v1| API
  AD -->|REST /api/v1| API
  PAY --> BN & MO & TP
  MO <--> EXT1
  TP <--> EXT2
  EXT1 -. signed callback .-> WH
  EXT2 -. signed callback .-> WH
  WH --> PAY
  API --> PG
  API --> RD
  API --> S3
```

**Decisions**

| Topic | Decision | Why |
|---|---|---|
| Monorepo | pnpm workspaces + Turborepo | Shared types/DB package, cached builds |
| Admin | Separate `apps/admin` app | Different auth cookie scope, bundle, deploy cadence, and attack surface from the public storefront |
| API | NestJS + REST + Swagger (`/api/v1`) | Module boundaries match the domain; DI makes the payment adapter pattern clean |
| ORM | Prisma 7 (pinned 7.10.1) + `@prisma/adapter-pg` | Typed queries; URLs live in `prisma.config.ts` |
| IDs | UUIDv7 | Time-ordered (index-friendly), non-guessable |
| Money | `DECIMAL(12,2)`, `Prisma.Decimal` in code | No float drift; no currency column (USD only) |
| Time | UTC in DB; `Asia/Dili` for logic; `businessDate DATE` on orders & payments | Daily cutoffs/analytics don't depend on query-time timezone math |
| i18n | `languages` table + `<Entity>Translation` tables, fallback to `en` | All 11 ASEAN locales; admin can enable/disable; missing translation never breaks a page |
| Receipts | Private bucket + signed URLs (5 min) | Bank slips are sensitive |

## 2. Payment flow & state machines

```mermaid
sequenceDiagram
  autonumber
  participant U as Customer
  participant SF as Storefront
  participant API as API (Payments)
  participant AD as Gateway adapter
  participant G as Mosan / T-Pay
  participant F as Finance (Admin)

  U->>SF: Checkout (method = Mosan)
  SF->>API: POST /checkout (Idempotency-Key)
  API->>API: Reserve stock, create Order(PENDING) + Payment(PENDING)
  API->>AD: initiate(payment, phone)
  AD->>G: merchant initiation (or MOCK: QR + txn id)
  G-->>U: Push / USSD prompt on wallet
  alt Webhook arrives
    G->>API: POST /webhooks/mosan (signed)
    API->>API: Store WebhookLog first, verify HMAC + timestamp, dedupe by event id
    API->>API: Payment → PAID, Order → PAID, EARN reward points
  else Webhook missed
    API->>AD: poll status (job)
    AD->>G: GET transaction status
  end
  Note over U,F: BNCTL bank transfer path
  U->>SF: Pick BNCTL → sees account + reference JCK-YYYYMMDD-XXXX
  U->>API: Upload slip (private bucket)
  API->>API: Payment → AWAITING_VERIFICATION
  F->>API: Approve / Reject (+note) → PaymentEvent + AuditLog
```

```mermaid
stateDiagram-v2
  direction LR
  state "Payment" as P {
    [*] --> PENDING
    PENDING --> AWAITING_VERIFICATION: BNCTL slip uploaded
    AWAITING_VERIFICATION --> PAID: Finance approves
    AWAITING_VERIFICATION --> REJECTED: Finance rejects
    REJECTED --> AWAITING_VERIFICATION: customer re-uploads
    PENDING --> PAID: Mosan / T-Pay confirmed
    PENDING --> FAILED: declined
    PENDING --> EXPIRED: TTL passed
    PENDING --> CANCELLED
    PAID --> REFUNDED
    PAID --> PARTIALLY_REFUNDED
  }
```

```mermaid
stateDiagram-v2
  direction LR
  [*] --> PENDING
  PENDING --> PAID
  PENDING --> CANCELLED
  PAID --> PACKING
  PACKING --> READY_FOR_PICKUP: pickup
  PACKING --> SHIPPED: delivery
  SHIPPED --> DELIVERED
  READY_FOR_PICKUP --> DELIVERED: handed over
  PAID --> CANCELLED: refund
```

Adapter contract (implemented in Phase 2):

```ts
interface PaymentGatewayInterface {
  readonly method: PaymentMethod;
  initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult>;
  getStatus(payment: Payment): Promise<GatewayStatus>;
  verifyWebhook(rawBody: string, headers: Headers): WebhookVerification;
  parseWebhook(rawBody: string): GatewayEvent;
  refund?(payment: Payment, amount: Decimal): Promise<RefundResult>;
}
```

## 3. Data model map

```mermaid
erDiagram
  USER ||--o{ ORDER : places
  USER ||--o| REWARD_ACCOUNT : has
  USER ||--o| CART : owns
  USER ||--o{ ADDRESS : saves
  MUNICIPALITY ||--|| SHIPPING_RATE : "fee per"
  MUNICIPALITY ||--o{ ADDRESS : in
  CATEGORY ||--o{ CATEGORY : parent
  PRODUCT }o--o{ CATEGORY : "product_categories"
  PRODUCT }o--o| BRAND : by
  PRODUCT ||--o{ PRODUCT_VARIANT : has
  PRODUCT_VARIANT }o--o{ ATTRIBUTE_VALUE : "size/color"
  PRODUCT_VARIANT ||--o{ STOCK_MOVEMENT : ledger
  ORDER ||--o{ ORDER_ITEM : contains
  ORDER ||--o{ ORDER_STATUS_HISTORY : tracks
  ORDER ||--o{ PAYMENT : paid_by
  PAYMENT ||--o{ BANK_TRANSFER_PROOF : "BNCTL slips"
  PAYMENT ||--o{ PAYMENT_EVENT : log
  PAYMENT ||--o{ WEBHOOK_LOG : callbacks
  PAYMENT ||--o{ REFUND : refunds
  REWARD_ACCOUNT ||--o{ REWARD_TRANSACTION : ledger
  REWARD_ACCOUNT }o--o| REWARD_TIER : tier
  DISCOUNT_CODE ||--o{ DISCOUNT_REDEMPTION : used
  FLASH_SALE ||--o{ FLASH_SALE_ITEM : prices
  LANGUAGE ||--o{ PRODUCT : "translations (x11 tables)"
  STORE_LOCATION ||--o{ STORE_HOURS : opens
```

Model groups (`packages/database/prisma/schema.prisma`, 54 models, 17 enums):

| Group | Models |
|---|---|
| Localization | `Language` (translation tables live with each entity: 11 in total) |
| Identity | `User`, `RefreshToken`, `PasswordResetToken`, `Address` |
| Geography | `Municipality`, `ShippingRate` |
| Catalog | `Category`, `Brand`, `Product`, `ProductCategory`, `ProductImage`, `Attribute`, `AttributeValue`, `ProductVariant`, `VariantAttributeValue`, `StockMovement` |
| Cart & Orders | `Cart`, `CartItem`, `Order`, `OrderItem`, `OrderStatusHistory` |
| Payments | `Payment`, `BankTransferProof`, `PaymentEvent`, `WebhookLog`, `Refund`, `BankAccount`, `PaymentGatewayConfig` |
| Promotions & Rewards | `DiscountCode`, `DiscountRedemption`, `FlashSale`, `FlashSaleItem`, `RewardTier`, `RewardAccount`, `RewardTransaction` |
| CMS | `Banner`, `Announcement`, `StoreLocation`, `StoreHours`, `CmsPage`, `Setting` |
| Audit | `AuditLog` |

Invariants enforced in `prisma/sql/constraints.sql` (not expressible in Prisma): non-negative money and stock, `grandTotal = subtotal − discounts + shipping + tax`, reserved ≤ on-hand, one default address per user, one primary category/image per product, a slip hash can be APPROVED only once, TL wallet number format, append-only triggers on `audit_logs`, `stock_movements`, `payment_events`, `reward_transactions`, `order_status_history`.

> Because those ledgers are append-only, users and orders are **never hard-deleted** (their `ON DELETE SET NULL` actions would be blocked by the trigger). Use soft delete / anonymisation instead.

## 4. RBAC (enforced in the API with a `@Roles()` guard; matrix finalised in Phase 2)

| Capability | SUPER_ADMIN | STORE_MANAGER | FINANCE_STAFF | FULFILLMENT_STAFF |
|---|:-:|:-:|:-:|:-:|
| Dashboard analytics | ✔ | ✔ | ✔ (revenue/payments) | – |
| Catalog, inventory, translations | ✔ | ✔ | – | stock view |
| Orders & fulfillment status | ✔ | ✔ | view | ✔ |
| BNCTL slip approve/reject, webhook logs, refunds | ✔ | – | ✔ | – |
| Rewards, discounts, flash sales | ✔ | ✔ | – | – |
| CMS (banner, announcement, store hours) | ✔ | ✔ | – | – |
| Settings (bank account, gateway modes, shipping, languages) | ✔ | – | bank account only | – |
| Users & roles, audit log | ✔ | – | audit (own domain) | – |

## 5. Storefront reference (from the supplied mockup)

| Mockup element | Implementation note |
|---|---|
| Black announcement bar + language switcher | `Announcement` rows (translatable); switcher lists active `Language` rows |
| Sticky header: green logo block, MEN · WOMEN · KIDS · FRAGRANCES · WATCHES · HOME & LIVING, green **JACK'S REWARDS**, STORE LOCATOR, search, cart badge, account | Top-level `Category` rows (ordered) + fixed links; cart count from Zustand synced to server cart |
| Hero carousel (split banner, dual CTA, dots) | `Banner` (placement `HERO`) + `BannerTranslation` |
| Popular Categories (4 cards, overlay labels) | `Category.isFeatured` / `featuredSortOrder` |
| Rewards Club sidebar (dark card, JOIN NOW) | `RewardTier` / `RewardAccount`; card shows member number + points |
| Trust strip (Pick up · Nationwide delivery · Support) | Static i18n messages; pickup links to `StoreLocation` |
| Mockup heading "KATEGORI TERPOPULER" | Confirms localized headings are expected (Indonesian here) — all UI strings go through `next-intl` |

Tokens: green `#9AC92B` (hover `#86B322`), ink `#111111`, surface `#F5F6F7`, muted `#666666`. Non-Latin scripts use Noto Sans Thai / Khmer / Lao / Myanmar via `Language.fontFamily`.

## 6. Repository layout

```
.
├─ apps/
│  ├─ api/            NestJS REST API + Swagger          (Phase 2)
│  ├─ storefront/     Next.js customer site              (Phase 3)
│  └─ admin/          Next.js backoffice                 (Phase 4)
├─ packages/
│  ├─ database/       Prisma schema, SQL constraints, client, seed   ← Phase 1 (done)
│  └─ shared/         Zod schemas, locale/municipality constants, Dili time helpers  (Phase 2)
├─ infra/docker/      Postgres init, per-service Dockerfiles          (Phase 5)
├─ docs/              Architecture & guides
├─ .env.example
├─ docker-compose.yml                                                 (Phase 5)
├─ turbo.json · pnpm-workspace.yaml · tsconfig.base.json
```

## 7. Assumptions to confirm

1. **Order number = BNCTL transfer memo** (`JCK-YYYYMMDD-XXXX`, random 4-char code from an unambiguous alphabet, date in Asia/Dili). Retry payments use `-2`, `-3` suffixes.
2. **Rewards defaults:** 1 point per $1 spent, 100 points = $1 off, points earned when the order becomes `PAID` (reversed on cancel/refund). All editable in Admin.
3. **Single stock location** (Timor Plaza). Multi-warehouse would add an `InventoryLocation` table later.
4. **Guest checkout is allowed** (`Order.userId` nullable); rewards need an account.
5. **Tax:** `taxTotal` exists but defaults to `0`.
6. **Mosan / T-Pay real API specs are not public:** adapters follow a standard initiate / callback / status-poll shape, with endpoint paths and signature format isolated in each adapter so they can be adjusted once merchant docs arrive. Both default to `MOCK` mode.
7. **Local tooling:** Node 22 LTS is pinned in `.nvmrc`; Prisma warned that your Node 26 isn't officially supported yet (it still worked).
