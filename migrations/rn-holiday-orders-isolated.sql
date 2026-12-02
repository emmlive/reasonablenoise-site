-- Holiday-only durable payment ledger. Do not reuse or modify existing catalog tables.
-- Apply only to a dedicated RN_HOLIDAY_ORDERS_DB binding in the approved environment.
CREATE TABLE IF NOT EXISTS holiday_orders (
  order_reference TEXT PRIMARY KEY,
  session_id TEXT UNIQUE,
  cart_json TEXT NOT NULL,
  expected_subtotal_cents INTEGER NOT NULL CHECK(expected_subtotal_cents BETWEEN 2400 AND 28800),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at TEXT,
  event_id TEXT,
  amount_total_cents INTEGER,
  customer_email TEXT
);
CREATE INDEX IF NOT EXISTS idx_holiday_orders_status_created ON holiday_orders(status, created_at);
