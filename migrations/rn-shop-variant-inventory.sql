-- Additive only; no rows seeded, no existing catalog/order/payment state changed.
CREATE TABLE IF NOT EXISTS rn_shop_variant_inventory (
 product_id TEXT NOT NULL REFERENCES rn_shop_products(id),
 size TEXT NOT NULL CHECK(size IN ('S','M','L','XL','2XL')),
 color TEXT NOT NULL CHECK(color IN ('White','Cream','Heather gray','Black')),
 status TEXT NOT NULL CHECK(status IN ('unconfirmed','available','unavailable')),
 confirmed_at TEXT NOT NULL,
 PRIMARY KEY(product_id,size,color)
);
