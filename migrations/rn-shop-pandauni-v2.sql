-- Additive only; no existing order tables modified.
CREATE TABLE rn_shop_products_v2 (
 id TEXT PRIMARY KEY CHECK(length(id) BETWEEN 1 AND 80),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 collection TEXT NOT NULL CHECK(collection IN ('Holiday','Varsity','Future','Custom','PandaUni')),
 mockup_path TEXT NOT NULL,
 price_cents INTEGER CHECK(price_cents IS NULL OR (typeof(price_cents)='integer' AND price_cents BETWEEN 1 AND 100000)),
 availability TEXT NOT NULL DEFAULT 'unconfirmed' CHECK(availability IN ('unconfirmed','in_stock','out_of_stock')),
 visible INTEGER NOT NULL DEFAULT 0 CHECK(visible IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO rn_shop_products_v2 (id,name,collection,mockup_path,price_cents,availability,visible,updated_at)
SELECT id,name,collection,mockup_path,price_cents,availability,visible,updated_at FROM rn_shop_products;
DROP TABLE rn_shop_products;
ALTER TABLE rn_shop_products_v2 RENAME TO rn_shop_products;
INSERT OR IGNORE INTO rn_shop_products (id,name,collection,mockup_path) VALUES
('pandauni-classic','PandaUni — Classic','PandaUni','/print-designs/pandauni-classic/product-mockup.webp'),
('pandauni-nature-wave','PandaUni — Nature Wave','PandaUni','/print-designs/pandauni-nature-wave/product-mockup.webp'),
('pandauni-chest-logo','PandaUni — Chest Logo','PandaUni','/print-designs/pandauni-chest-logo/product-mockup.webp');
