-- Additive, repeatable migration; existing collection settings are never reset.
CREATE TABLE IF NOT EXISTS rn_shop_collections (
  collection TEXT PRIMARY KEY CHECK (collection IN ('Holiday','Varsity','Future','Custom','PandaUni')),
  mode TEXT NOT NULL DEFAULT 'open' CHECK (mode IN ('open','closed','scheduled')),
  starts_on TEXT,
  ends_on TEXT,
  CHECK ((mode IN ('open','closed') AND starts_on IS NULL AND ends_on IS NULL)
    OR (mode = 'scheduled' AND starts_on IS NOT NULL AND ends_on IS NOT NULL AND starts_on <= ends_on))
);
INSERT OR IGNORE INTO rn_shop_collections (collection) VALUES ('Holiday'),('Varsity'),('Future'),('Custom'),('PandaUni');
