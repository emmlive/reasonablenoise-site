import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const home = read("src/pages/index.astro");
const transfers = read("src/pages/dtf-transfers.astro");
const contact = read("functions/api/contact.js");
const originalCheckout = read("functions/api/create-checkout-session.js");

test("desktop and mobile print shop navigation restores DTF and Gang Sheet entry", () => {
  assert.match(home, /href="\/dtf-shirts\/"/);
  assert.match(home, /href="\/dtf-transfers\/"/);
  assert.match(home, /Mobile print-shop navigation/);
  assert.match(home, /href="\/upload-design"/);
  assert.match(home, /href="\/usdot-stickers"/);
});
test("DTF transfers route remains quote-first using the existing contact endpoint", () => {
  assert.match(transfers, /id="rn-transfer-form"/);
  assert.match(transfers, /fetch\("\/api\/contact"/);
  assert.match(transfers, /gang sheet/i);
  assert.match(transfers, /Build a gang sheet/);
  assert.match(transfers, /not available at launch/);
  assert.match(contact, /isDtfContact/);
  assert.match(contact, /MAX_DTF_ARTWORK_BYTES/);
});
test("existing customer checkout and upload routes are preserved", () => {
  assert.match(originalCheckout, /onRequestPost/);
  assert.match(home, /href="\/upload-design"/);
  assert.doesNotMatch(home, /RN_PUBLIC_CATALOG_ENABLED|RN_CATALOG_ADMIN_ENABLED/);
});
