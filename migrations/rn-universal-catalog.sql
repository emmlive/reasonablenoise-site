-- Additive only; no existing order tables modified.
CREATE TABLE IF NOT EXISTS rn_shop_products (
 id TEXT PRIMARY KEY CHECK(length(id) BETWEEN 1 AND 80),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 collection TEXT NOT NULL CHECK(collection IN ('Holiday','Varsity','Future','Custom')),
 mockup_path TEXT NOT NULL,
 price_cents INTEGER CHECK(price_cents IS NULL OR (typeof(price_cents)='integer' AND price_cents BETWEEN 1 AND 100000)),
 availability TEXT NOT NULL DEFAULT 'unconfirmed' CHECK(availability IN ('unconfirmed','in_stock','out_of_stock')),
 visible INTEGER NOT NULL DEFAULT 0 CHECK(visible IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO rn_shop_products (id,name,collection,mockup_path) VALUES
('ginger-snap','Ginger Snap','Holiday','/print-designs/ginger-snap/product-mockup.webp'),
('holiday-cheer','Holiday Cheer','Holiday','/print-designs/holiday-cheer/product-mockup.webp'),
('holiday-hoots','Holiday Hoots','Holiday','/print-designs/holiday-hoots/product-mockup.webp'),
('seasons-greetings','Season''s Greetings','Holiday','/print-designs/seasons-greetings/product-mockup.webp'),
('spirit-wildcats','Spirit — Wildcats Pride','Varsity','/print-designs/spirit-wildcats/product-mockup.webp'),
('legends-senior-year','Legends — Senior Year','Varsity','/print-designs/legends-senior-year/product-mockup.webp'),
('victory-champions','Victory — Class of 2025','Varsity','/print-designs/victory-champions/product-mockup.webp'),
('ambition-rocket','Ambition — Rocket','Future','/print-designs/ambition-rocket/product-mockup.webp');
