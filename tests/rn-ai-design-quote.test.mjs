import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_GARMENTS, aiQuoteHref, aiGarmentFromQuery, aiGarmentFromTopic } from "../src/utils/ai-design-quote.js";
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("three supported garment quote links round-trip into distinct existing DTF topics", () => {
  assert.deepEqual(AI_GARMENTS.map(g => g.id), ["t-shirt", "hoodie", "crewneck"]);
  for (const garment of AI_GARMENTS) {
    const url = new URL(aiQuoteHref(garment.id), "https://reasonablenoise.test");
    assert.equal(url.pathname, "/contact");
    assert.equal(aiGarmentFromQuery(url.searchParams), garment);
    assert.equal(aiGarmentFromTopic(garment.topic), garment);
    assert.match(garment.topic, /^DTF /);
  }
  assert.equal(new Set(AI_GARMENTS.map(g => g.topic)).size, 3);
});
test("unknown, duplicate and non-DTF query parameters never inject a garment or topic", () => {
  for (const input of ["topic=dtf", "topic=dtf&garment=__proto__", "topic=dtf&garment=%3Cscript%3E", "topic=merchandise&garment=hoodie", "topic=dtf&garment=hoodie&garment=crewneck"]) {
    assert.equal(aiGarmentFromQuery(new URLSearchParams(input)), undefined);
  }
  assert.throws(() => aiQuoteHref("https://example.test"));
  assert.equal(aiGarmentFromTopic("DTF T-shirt order quote"), undefined);
});
test("landing is discoverable and service-only, with no checkout offer or invented stock", () => {
  const page = read("src/pages/print-your-ai-design.astro");
  assert.match(page, /index, follow/);
  assert.match(page, /"@type": "Service"/);
  assert.match(page, /AI_GARMENTS.map/);
  assert.match(page, /aiQuoteHref\(garment.id\)/);
  assert.doesNotMatch(page, /"@type": "Product"|"offers":|checkout-session|stripe\.com/);
  for (const file of ["src/pages/index.astro","src/pages/dtf-shirts.astro"]) {
    assert.match(read(file), /href="\/print-your-ai-design\/"/);
    assert.match(read(file), /href="\/dtf-transfers\/"/);
    assert.match(read(file), /href="\/shop\/"/);
  }
  assert.match(read("public/sitemap.xml"), /<loc>https:\/\/reasonablenoise\.com\/print-your-ai-design\/<\/loc>/);
  assert.match(read("public/robots.txt"), /Allow: \//);
  assert.match(read("src/pages/shop.astro"), /noindex,\s*nofollow/);
});
test("AI inquiry prefill shares the existing quote submission and security logic", () => {
  const contact = read("src/pages/contact.astro");
  assert.match(contact, /aiGarmentFromQuery\(params\)\?\.topic \|\| "DTF T-shirt order quote"/);
  assert.match(contact, /AI_GARMENTS.map/);
  assert.match(contact, /selectedAiGarment.name/);
  assert.match(contact, /action: "dtf_artwork"/);
  assert.match(contact, /formData.set\("message", payload.message\)/);
  assert.match(contact, /fetch\("\/api\/contact"/);
  assert.match(contact, /topic==="merchandise"/);
});

test("AI apparel discovery has descriptive search content and a contextual crawlable link", () => {
  const page = read("src/pages/print-your-ai-design.astro");
  assert.match(page, /<h1[^>]*>Print your AI design on T-shirts, hoodies and crewnecks\.<\/h1>/);
  assert.match(page, /const description = "[^"]*custom DTF printing quote with US shipping or local pickup/);
  assert.match(page, /const canonical = "https:\/\/reasonablenoise\.com\/print-your-ai-design\/"/);
  assert.match(page, /<link rel="canonical" href=\{canonical\}/);
  assert.match(page, /areaServed: "United States"/);
  assert.match(page, /href="\/dtf-shirts\/"[^>]*>estimated custom T-shirt pricing<\/a>/);
  assert.match(read("src/pages/dtf-shirts.astro"), /href="\/print-your-ai-design\/"[^>]*>Print your AI design on a T-shirt, hoodie or crewneck sweatshirt<\/a>/);
  const sitemap = read("public/sitemap.xml");
  assert.equal((sitemap.match(/<loc>https:\/\/reasonablenoise\.com\/print-your-ai-design\/<\/loc>/g) || []).length, 1);
  assert.match(page, /No payment is collected when you submit your artwork/);
});
