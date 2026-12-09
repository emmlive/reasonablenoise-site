-- Isolated TEST payments only. No changes to existing merchandise or holiday orders.
CREATE TABLE IF NOT EXISTS rn_shop_test_checkouts (
 order_reference TEXT PRIMARY KEY CHECK(length(order_reference)=44),
 origin TEXT NOT NULL,
 cart_json TEXT NOT NULL CHECK(json_valid(cart_json) AND json_type(cart_json)='array'),
 subtotal_cents INTEGER NOT NULL CHECK(typeof(subtotal_cents)='integer' AND subtotal_cents BETWEEN 1 AND 1200000),
 shipping_cents INTEGER NOT NULL CHECK(shipping_cents IN (0,999)),
 tax_cents INTEGER NOT NULL DEFAULT 0 CHECK(tax_cents=0),
 total_cents INTEGER NOT NULL CHECK(total_cents=subtotal_cents+shipping_cents+tax_cents),
 fulfillment TEXT NOT NULL CHECK(fulfillment IN ('pickup','shipping')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','expired')),
 test_only INTEGER NOT NULL DEFAULT 1 CHECK(test_only=1),
 created_unix INTEGER NOT NULL,
 expires_unix INTEGER NOT NULL CHECK(expires_unix=created_unix+3600),
 session_id TEXT UNIQUE,
 session_url TEXT,
 event_id TEXT UNIQUE,
 paid_at TEXT,
 CHECK((fulfillment='pickup' AND shipping_cents=0) OR (fulfillment='shipping' AND shipping_cents=999)),
 CHECK((session_id IS NULL AND session_url IS NULL) OR (session_id IS NOT NULL AND session_url IS NOT NULL)),
 CHECK(status!='paid' OR (session_id IS NOT NULL AND event_id IS NOT NULL AND paid_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_rn_shop_test_checkouts_created ON rn_shop_test_checkouts(created_unix);
