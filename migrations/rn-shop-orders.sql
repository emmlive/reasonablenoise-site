-- Universal merchandise order drafts only. No changes to existing orders.
CREATE TABLE IF NOT EXISTS rn_shop_orders (
 order_reference TEXT PRIMARY KEY CHECK(length(order_reference) BETWEEN 20 AND 80),
 cart_json TEXT NOT NULL CHECK(json_valid(cart_json) AND json_type(cart_json)='array'),
 subtotal_cents INTEGER NOT NULL CHECK(typeof(subtotal_cents)='integer' AND subtotal_cents BETWEEN 1 AND 1200000),
 currency TEXT NOT NULL DEFAULT 'usd' CHECK(currency='usd'),
 fulfillment TEXT NOT NULL CHECK(fulfillment IN ('pickup','shipping')),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','cancelled')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_rn_shop_orders_status_created ON rn_shop_orders(status,created_at);
