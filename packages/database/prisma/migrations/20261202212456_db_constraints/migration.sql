-- =============================================================================
-- DB-level rules Prisma cannot express. Applied as a custom migration right after
-- the initial schema migration (Phase 2):
--   pnpm db:migrate --create-only --name db_constraints   (then paste this file in)
-- Idempotent where possible so it can be re-run safely.
-- =============================================================================

-- Extensions ------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- fuzzy product search
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Data integrity CHECKs -------------------------------------------------------
ALTER TABLE users
  ADD CONSTRAINT users_email_lowercase CHECK (email = lower(email));

-- Money is never negative; totals add up.
ALTER TABLE product_variants
  ADD CONSTRAINT variant_price_nonneg      CHECK (price >= 0),
  ADD CONSTRAINT variant_compare_gt_price  CHECK ("compareAtPrice" IS NULL OR "compareAtPrice" >= price),
  ADD CONSTRAINT variant_stock_nonneg      CHECK ("stockOnHand" >= 0 AND "stockReserved" >= 0),
  -- reservations can never exceed physical stock unless backorders are allowed
  ADD CONSTRAINT variant_reserved_le_onhand CHECK ("allowBackorder" OR "stockReserved" <= "stockOnHand");

ALTER TABLE cart_items         ADD CONSTRAINT cart_item_qty_pos   CHECK (quantity > 0);
ALTER TABLE order_items        ADD CONSTRAINT order_item_qty_pos  CHECK (quantity > 0),
                               ADD CONSTRAINT order_item_price_nn CHECK ("unitPrice" >= 0 AND "lineTotal" >= 0);

ALTER TABLE orders
  ADD CONSTRAINT order_amounts_nonneg CHECK (
    subtotal >= 0 AND "discountTotal" >= 0 AND "rewardDiscountTotal" >= 0
    AND "shippingTotal" >= 0 AND "taxTotal" >= 0 AND "grandTotal" >= 0),
  ADD CONSTRAINT order_grand_total_matches CHECK (
    "grandTotal" = subtotal - "discountTotal" - "rewardDiscountTotal" + "shippingTotal" + "taxTotal"),
  -- delivery orders must carry a destination; pickup orders must carry a pickup location
  ADD CONSTRAINT order_fulfillment_fields CHECK (
    ("fulfillmentMethod" = 'DELIVERY' AND "shipMunicipalityId" IS NOT NULL AND "shipAddressLine" IS NOT NULL)
    OR ("fulfillmentMethod" = 'PICKUP' AND "storeLocationId" IS NOT NULL));

ALTER TABLE payments
  ADD CONSTRAINT payment_amount_pos CHECK (amount > 0);

ALTER TABLE refunds
  ADD CONSTRAINT refund_amount_pos CHECK (amount > 0);

ALTER TABLE discount_codes
  ADD CONSTRAINT discount_code_upper   CHECK (code = upper(code)),
  ADD CONSTRAINT discount_pct_range    CHECK (type <> 'PERCENTAGE' OR (value > 0 AND value <= 100)),
  ADD CONSTRAINT discount_window_valid CHECK ("startsAt" IS NULL OR "endsAt" IS NULL OR "endsAt" > "startsAt");

ALTER TABLE flash_sales
  ADD CONSTRAINT flash_sale_window_valid CHECK ("endsAt" > "startsAt");

ALTER TABLE flash_sale_items
  ADD CONSTRAINT flash_item_price_nn  CHECK ("salePrice" >= 0),
  ADD CONSTRAINT flash_item_qty_limit CHECK ("quantityLimit" IS NULL OR "quantitySold" <= "quantityLimit");

ALTER TABLE reward_accounts
  ADD CONSTRAINT reward_balance_nonneg CHECK ("pointsBalance" >= 0 AND "lifetimePoints" >= 0);

ALTER TABLE store_hours
  ADD CONSTRAINT store_hours_dow CHECK ("dayOfWeek" BETWEEN 0 AND 6),
  ADD CONSTRAINT store_hours_open_close CHECK (
    "isClosed" OR ("opensAt" IS NOT NULL AND "closesAt" IS NOT NULL
                   AND "opensAt" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                   AND "closesAt" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'));

-- Phone numbers: Timor-Leste mobile wallets (+670 7[5-8]xxxxxx), E.164 ---------
ALTER TABLE payments
  ADD CONSTRAINT payment_phone_e164 CHECK (
    "customerPhone" IS NULL OR "customerPhone" ~ '^\+670(7[5-8])[0-9]{6}$');

-- Partial unique indexes ------------------------------------------------------
-- exactly one default address per user
CREATE UNIQUE INDEX IF NOT EXISTS addresses_one_default_per_user
  ON addresses ("userId") WHERE "isDefault";

-- at most one primary category per product
CREATE UNIQUE INDEX IF NOT EXISTS product_categories_one_primary
  ON product_categories ("productId") WHERE "isPrimary";

-- at most one primary image per product
CREATE UNIQUE INDEX IF NOT EXISTS product_images_one_primary
  ON product_images ("productId") WHERE "isPrimary";

-- only one Language may be the default
CREATE UNIQUE INDEX IF NOT EXISTS languages_one_default
  ON languages ((true)) WHERE "isDefault";

-- one pending/approved proof at a time per payment is enforced in the service layer;
-- but a given slip hash may only be APPROVED once system-wide (anti-reuse of the same receipt)
CREATE UNIQUE INDEX IF NOT EXISTS proofs_sha256_single_approval
  ON bank_transfer_proofs (sha256) WHERE status = 'APPROVED';

-- Search indexes --------------------------------------------------------------
CREATE INDEX IF NOT EXISTS product_translations_title_trgm
  ON product_translations USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS product_translations_fts
  ON product_translations USING gin (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce("shortDescription",'')));

-- Immutability of ledgers / audit trails --------------------------------------
-- Append-only: block UPDATE and DELETE on audit & ledger tables.
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed (append-only table)', TG_OP, TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['audit_logs','stock_movements','payment_events','reward_transactions','order_status_history']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_immutable ON %I', t, t);
    EXECUTE format(
      'CREATE TRIGGER %I_immutable BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION forbid_mutation()',
      t, t);
  END LOOP;
END $$;
