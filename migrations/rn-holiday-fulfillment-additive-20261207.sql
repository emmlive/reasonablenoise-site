-- Add fulfillment provenance to the existing, isolated holiday ledger.
-- Apply ONCE to RN_HOLIDAY_ORDERS_DB after the original holiday_orders migration.
-- No changes to the sticker order storage or other D1 bindings.
ALTER TABLE holiday_orders ADD COLUMN customer_phone TEXT;
ALTER TABLE holiday_orders ADD COLUMN shipping_name TEXT;
ALTER TABLE holiday_orders ADD COLUMN shipping_address_json TEXT;
ALTER TABLE holiday_orders ADD COLUMN amount_tax_cents INTEGER;
ALTER TABLE holiday_orders ADD COLUMN amount_shipping_cents INTEGER;
ALTER TABLE holiday_orders ADD COLUMN payment_intent_id TEXT;
ALTER TABLE holiday_orders ADD COLUMN fulfillment_status TEXT NOT NULL DEFAULT 'pending_payment'
  CHECK (fulfillment_status IN ('pending_payment', 'manual_review', 'needs_shipping_review'));
