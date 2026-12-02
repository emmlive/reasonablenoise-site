import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RN_PRINT_DESIGNS } from "../src/data/rnPrintDesignLibrary.js";
const admin = readFileSync(new URL("../src/pages/admin-orders.astro", import.meta.url), "utf8");
const sticker = readFileSync(new URL("../functions/api/stripe-webhook.js", import.meta.url), "utf8");
test("exactly eight approved source designs have stable unique IDs and 12x13-inch print areas", () => {
  assert.equal(RN_PRINT_DESIGNS.length, 8);
  assert.equal(new Set(RN_PRINT_DESIGNS.map(d=>d.id)).size, 8);
  assert.equal(RN_PRINT_DESIGNS.filter(d=>d.category==="Holiday").length, 4);
  assert.equal(RN_PRINT_DESIGNS.filter(d=>d.category==="School").length, 4);
  for (const d of RN_PRINT_DESIGNS) {
    assert.match(d.id,/^[a-z0-9-]+$/);
    assert.equal(d.printWidthInches,12);
    assert.equal(d.printHeightInches,13);
    assert.equal(d.targetWidthPixels,3600);
    assert.equal(d.targetHeightPixels,3900);
    assert.equal(d.printMasterReady,false);
    assert.equal(d.prepressStatus,"review_required");
  }
});
test("admin library is a read-only metadata reference and never starts production or live payments", () => {
  assert.match(admin, /RN_PRINT_DESIGNS.map/);
  assert.match(admin, /Copy design reference/);
  assert.match(admin, /Prepress review required/);
  assert.match(admin, /not yet verified/);
  assert.doesNotMatch(admin, /\/api\/holiday-checkout/);
  assert.match(sticker, /order_type === "sticker_order"/);
});
