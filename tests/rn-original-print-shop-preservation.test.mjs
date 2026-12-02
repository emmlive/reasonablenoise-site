import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const home = read("src/pages/index.astro");
const shop = read("src/pages/shop.astro");
const transfers = read("src/pages/dtf-transfers.astro");
const checkout = read("functions/api/create-checkout-session.js");
const upload = read("src/pages/upload-design.astro");
const webhook = read("functions/api/stripe-webhook.js");
const middleware = read("functions/api/_middleware.js");

test("original homepage structure, copy and SEO survived the light-theme restoration", () => {
  for (const section of ["products", "services", "process", "quote", "dtf-coming-soon", "home-faq"]) {
    assert.match(home, new RegExp('id="' + section + '"'), section);
  }
  for (const copy of [
    "Custom printing made clear, from your idea to your order.",
    "USDOT Sticker Sets",
    "Custom Business Decals",
    "Fleet Lettering",
    "From idea to print-ready sticker without the back and forth.",
    "Start Secure Order",
    "DTF T-Shirt Printing for brands, teams, and small businesses.",
    "From $24", "From $20/shirt", "From $18/shirt",
    "Bring your own shirt", "Print-only quote",
  ]) assert.ok(home.includes(copy), copy);
  assert.match(home, /"@type": "FAQPage"/);
  assert.match(home, /"@type": "Organization"/);
  assert.match(home, /"@type": "WebSite"/);
  assert.match(home, /<QuickQuote \/>/);
  assert.match(home, /<BrandAssurance theme="light" \/>/);
  assert.match(home, /<SiteAnalytics \/>/);
  assert.match(home, /<WhatsAppChat \/>/);
});

test("new features add links without replacing original print ordering", () => {
  assert.match(home, /href="\/shop\/"/);
  assert.match(home, /href="\/dtf-transfers\/"/);
  assert.match(home, /href="\/dtf-transfers\/#transfer-quote"/);
  assert.match(home, /href="\/upload-design"/);
  assert.match(home, /href="\/usdot-stickers"/);
  assert.match(home, /href="\/dtf-shirts"/);
  assert.match(home, /data-rn-primary-quote-cta/);
  assert.match(shop, /const hiddenUsdots = new Set/);
  assert.match(transfers, /id="rn-transfer-form"/);
  assert.match(transfers, /Quote submissions are unavailable in this isolated preview/);
});

test("original artwork upload and checkout endpoints remain, without enabling new flags", () => {
  assert.match(upload, /id="order-form"/);
  assert.match(upload, /\/api\/create-checkout-session/);
  assert.match(checkout, /RN_CATALOG_CHECKOUT_GATE_ENABLED|authorizeCatalogCheckout/);
  assert.match(webhook, /verifyCatalogSnapshot/);
  assert.match(middleware, /isolatedCatalogHost/);
  assert.doesNotMatch(home, /RN_CATALOG_ADMIN_ENABLED\s*=\s*"true"/);
  assert.doesNotMatch(home, /RN_PUBLIC_CATALOG_ENABLED\s*=\s*"true"/);
});

test("original homepage now uses light background while preserving legible CTAs", () => {
  assert.match(home, /bg-\[#F9FAF8\] text-\[#162234\]/);
  assert.match(home, /bg-\[#175CD3\][^"]*text-white/);
  assert.match(home, /Start Secure Order/);
  assert.match(home, /bg-\[#162234\][^"]*text-white/);
  assert.match(home, /Estimated DTF Pricing/);
  assert.match(home, /border-blue-200 bg-\[#EDF5FC\]/);
  assert.match(home, /aria-label="Main navigation"/);
});

test("mobile print-shop navigation adds routes without replacing original checkout or desktop links", () => {
  assert.match(home, /aria-label="Mobile print-shop navigation"/);
  assert.match(home, /overflow-x-auto[^"]*lg:hidden/);
  assert.match(home, /aria-label="Main navigation"/);
  assert.match(home, /lg:flex/);
  const block = home.split('aria-label="Mobile print-shop navigation"')[1].split("</nav>")[0];
  for (const target of ["/shop/", "/usdot-stickers", "/dtf-shirts", "/dtf-transfers/"]) {
    assert.ok(block.includes('href="' + target + '"'), "mobile navigation missing " + target);
  }
  assert.match(block, /shrink-0/);
  assert.match(block, /focus-visible:outline-2/);
  assert.match(home, /href="#quick-quote"/);
  assert.match(home, /href="\/upload-design"/);
});
