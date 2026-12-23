-- Additive test checkout ledger; never modifies the draft or legacy order tables.
CREATE TABLE IF NOT EXISTS rn_shop_payments (
 reference TEXT PRIMARY KEY,
 selection_json TEXT NOT NULL CHECK(json_valid(selection_json)),
 cart_json TEXT NOT NULL CHECK(json_valid(cart_json)),
 subtotal_cents INTEGER NOT NULL CHECK(subtotal_cents BETWEEN 1 AND 1200000),
 shipping_cents INTEGER NOT NULL CHECK(shipping_cents IN (0,999)),
 fulfillment TEXT NOT NULL CHECK(fulfillment IN ('pickup','shipping')),
 stripe_params TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 session_id TEXT UNIQUE,
 checkout_url TEXT,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','expired','failed')),
 total_cents INTEGER,
 tax_cents INTEGER,
 customer_json TEXT CHECK(customer_json IS NULL OR json_valid(customer_json)),
 paid_at TEXT,
 event_id TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((fulfillment='pickup' AND shipping_cents=0) OR (fulfillment='shipping' AND shipping_cents=999))
);
CREATE INDEX IF NOT EXISTS idx_rn_shop_payments_status ON rn_shop_payments(status,created_at);
