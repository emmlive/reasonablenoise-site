import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onRequestPost, __holidayTest } from "../functions/api/holiday-checkout.js";

const source = readFileSync(new URL("../functions/api/holiday-checkout.js", import.meta.url), "utf8");
const site = readFileSync(new URL("../src/pages/holiday-shirts.astro", import.meta.url), "utf8");
const sticker = readFileSync(new URL("../functions/api/stripe-webhook.js", import.meta.url), "utf8");
const dtf = readFileSync(new URL("../src/pages/dtf-shirts.astro", import.meta.url), "utf8");
const policyDb={prepare(){return {all:async()=>({results:["Holiday","Varsity","Future","Custom","PandaUni"].map(collection=>({collection,mode:"open",starts_on:null,ends_on:null}))})}}};
const env = { RN_SHOP_CATALOG_DB:policyDb, RN_HOLIDAY_CHECKOUT_ENABLED: "true", STRIPE_SECRET_KEY: "sk_test_mock12345", SITE_URL: "https://reasonablenoise.com" };
const good = { items: [{ id: "reindeer", size: "M", color: "white", quantity: 2 }] };

function request(body = good, origin = "https://reasonablenoise.com") {
  return new Request("https://reasonablenoise.com/api/holiday-checkout", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
function context(body = good, overrides = {}, origin) {
  return { request: request(body, origin), env: { ...env, ...overrides } };
}

test("holiday payments disabled by default even with Stripe test key", async () => {
  const response = await onRequestPost(context(good, { RN_HOLIDAY_CHECKOUT_ENABLED: "" }));
  assert.equal(response.status, 503);
});

test("live Stripe key rejected even if operator enables holiday gate", async () => {
  const response = await onRequestPost(context(good, { STRIPE_SECRET_KEY: "sk_live_not_allowed" }));
  assert.equal(response.status, 503);
});

test("foreign request origin rejected", async () => {
  assert.equal((await onRequestPost(context(good, {}, "https://attacker.example"))).status, 403);
});

test("bad product, forged price, unsupported size/color and quantity are rejected", () => {
  const invalid = [
    [{ id: "other", size: "M", color: "white", quantity: 1 }],
    [{ id: "reindeer", size: "XXXL", color: "white", quantity: 1 }],
    [{ id: "reindeer", size: "M", color: "black", quantity: 1 }],
    [{ id: "reindeer", size: "M", color: "white", quantity: 0 }],
    [{ id: "reindeer", size: "M", color: "white", quantity: 1.5 }],
    [{ id: "reindeer", size: "M", color: "white", quantity: 13 }],
    Array.from({ length: 13 }, () => ({ id: "reindeer", size: "M", color: "white", quantity: 1 })),
  ];
  for (const cart of invalid) assert.equal(__holidayTest.validateCart(cart), null);
});

test("fake price in browser cart never changes server unit amount", async () => {
  const original = globalThis.fetch;
  let posted;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, "https://api.stripe.com/v1/checkout/sessions");
      posted = new URLSearchParams(init.body);
      return new Response(JSON.stringify({ url: "https://checkout.stripe.com/c/pay/cs_test_fake" }), { status: 200 });
    };
    const response = await onRequestPost(context({ items: [{ ...good.items[0], price: 1, order_type: "sticker_order" }] }));
    assert.equal(response.status, 200);
    assert.equal(posted.get("line_items[0][price_data][unit_amount]"), "2400");
    assert.equal(posted.get("line_items[0][quantity]"), "2");
    assert.equal(posted.get("metadata[order_type]"), "holiday_shirt_test");
    assert.equal(posted.get("metadata[fulfillment_status]"), "manual_review_only");
    assert.equal(posted.get("shipping_address_collection[allowed_countries][0]"), "US");
    assert.equal(posted.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"), "999");
    assert.match(posted.get("success_url"), /holiday-order-return/);
    assert.doesNotMatch(posted.get("success_url"), /order-success/);
  } finally { globalThis.fetch = original; }
});

test("no Stripe API call occurs on invalid cart", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = () => { throw Error("must not call Stripe"); };
    assert.equal((await onRequestPost(context({ items: [{ id: "reindeer", size: "M", color: "white", quantity: 999 }] }))).status, 400);
  } finally { globalThis.fetch = original; }
});

test("holiday products are separate from DTF quote-first and sticker fulfillment", () => {
  assert.equal(Object.keys(__holidayTest.PRODUCTS).length, 4);
  assert.equal(__holidayTest.UNIT_CENTS, 2400);
  assert.match(site, /data-add/);
  assert.match(site, /holiday-checkout/);
  assert.match(site, /concept mockups|illustrative concepts|imagery is illustrative/i);
  assert.match(dtf, /Request DTF Order Quote/);
  assert.match(sticker, /order_type === "sticker_order"/);
  assert.doesNotMatch(source, /metadata\[order_type\].*sticker_order/);
  assert.match(source, /RN_HOLIDAY_LIVE_RELEASE_VERIFIED/);
  assert.match(source, /RN_HOLIDAY_ORDERS_DB/);
});

test("holiday storefront uses a non-payment shirt request while fulfillment is unverified", () => {
  assert.match(site, /Request these shirts/);
  assert.match(site, /mailto:info@reasonablenoise\.com/);
  assert.match(site, /Please confirm artwork, availability, shipping and final pricing before payment/);
  assert.match(site, /checkoutReady/);
  assert.match(site, /fetch\("\/api\/holiday-checkout"/);
  assert.match(site, /No payment is taken/);
});

test("live checkout stays OFF without every independent launch condition", async () => {
  const { checkoutMode } = __holidayTest;
  const base = {
    RN_HOLIDAY_CHECKOUT_ENABLED: "true",
    STRIPE_SECRET_KEY: "sk_live_dummy12345",
    RN_HOLIDAY_LIVE_CHECKOUT_ENABLED: "true",
    RN_HOLIDAY_LIVE_RELEASE_VERIFIED: "true",
    RN_HOLIDAY_INVENTORY_APPROVED: "true",
    RN_HOLIDAY_FULFILLMENT_APPROVED: "true",
    RN_HOLIDAY_TAX_APPROVED: "true",
    RN_HOLIDAY_WEBHOOK_SECRET: "whsec_mock12345",
    RN_HOLIDAY_ORDERS_DB: { prepare() {} },
  };
  assert.equal(checkoutMode(base), "live");
  for(const key of Object.keys(base)) {
    assert.equal(checkoutMode({ ...base, [key]: null }), "off", "missing "+key+" must fail closed");
  }
  assert.equal((await onRequestPost(context(good,{...base,RN_HOLIDAY_ORDERS_DB:null}))).status,503);
});
test("live checkout persists exact cart before creating a session", async () => {
  let inserted, saved, stripeCalled=false;
  const db={prepare(sql){ if(sql.startsWith("SELECT")) return {async first(){ return null; }}; return {bind(...params){
    return {async run(){
      if(sql.startsWith("INSERT")){inserted=params;return{meta:{changes:1}};}
      if(sql.startsWith("UPDATE")){saved=params;return{meta:{changes:1}};}
      throw Error("Unexpected SQL");
    }};}};}};
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async(url,options)=>{
      assert.ok(inserted,"order record must exist before Stripe call");
      stripeCalled=true;
      const body=new URLSearchParams(options.body);
      assert.equal(body.get("metadata[order_type]"),"holiday_shirt");
      assert.equal(body.get("payment_method_types[0]"),"card");
      assert.equal(body.get("automatic_tax[enabled]"),"true");
      assert.equal(body.get("line_items[0][price_data][unit_amount]"),"2400");
      return new Response(JSON.stringify({id:"cs_live_mock12345",url:"https://checkout.stripe.com/c/pay/cs_live_mock12345"}));
    };
    const response=await onRequestPost(context(good,{
      STRIPE_SECRET_KEY:"sk_live_mock12345",
      RN_HOLIDAY_LIVE_CHECKOUT_ENABLED:"true",
      RN_HOLIDAY_LIVE_RELEASE_VERIFIED:"true",
      RN_HOLIDAY_INVENTORY_APPROVED:"true",
      RN_HOLIDAY_FULFILLMENT_APPROVED:"true",
      RN_HOLIDAY_TAX_APPROVED:"true",
      RN_HOLIDAY_WEBHOOK_SECRET:"whsec_mock12345",
      RN_HOLIDAY_ORDERS_DB:db
    }));
    assert.equal(response.status,200);
    assert.equal(stripeCalled,true);
    assert.deepEqual(JSON.parse(inserted[1]),good.items);
    assert.equal(inserted[2],4800);
    assert.equal(saved[0],"cs_live_mock12345");
  } finally {globalThis.fetch=original;}
});

test("ready check fails closed if holiday database migration is missing", async () => {
  const {onRequestGet} = await import("../functions/api/holiday-checkout.js");
  const base = {
    RN_HOLIDAY_CHECKOUT_ENABLED:"true",
    STRIPE_SECRET_KEY:"sk_live_mock12345",
    RN_HOLIDAY_LIVE_CHECKOUT_ENABLED:"true",
    RN_HOLIDAY_LIVE_RELEASE_VERIFIED:"true",
    RN_HOLIDAY_INVENTORY_APPROVED:"true",
    RN_HOLIDAY_FULFILLMENT_APPROVED:"true",
    RN_HOLIDAY_TAX_APPROVED:"true",
    RN_HOLIDAY_WEBHOOK_SECRET:"whsec_mock12345"
  };
  const uninitialized={prepare(){return{async first(){throw Error("no such table: holiday_orders");}};}};
  const missing=await onRequestGet({env:{...base,RN_HOLIDAY_ORDERS_DB:uninitialized}});
  const missingResult=await missing.json();
  assert.equal(missingResult.checkoutReady,false);
  assert.equal(missingResult.ordersDbReady,false);
  assert.equal(missingResult.ordersDbStatus,"query_unavailable");
  assert.deepEqual(Object.keys(missingResult).sort(), ["checkoutReady","ordersDbReady","ordersDbStatus"]);

  const ready=await onRequestGet({env:{...base,RN_SHOP_CATALOG_DB:policyDb,RN_HOLIDAY_ORDERS_DB:{prepare(){return{async first(){return null;}};}}}});
  const readyResult=await ready.json();
  assert.equal(readyResult.checkoutReady,true);
  assert.equal(readyResult.ordersDbReady,true);
  assert.equal(readyResult.ordersDbStatus,"ready");
  const checkoutResponse=await onRequestPost(context(good,{...base,RN_HOLIDAY_ORDERS_DB:uninitialized}));
  assert.equal(checkoutResponse.status,503);
});

test("bound D1 is checked with live payments disabled; no order data exposed", async () => {
  const {onRequestGet}=await import("../functions/api/holiday-checkout.js");
  let calls=0;
  const binding={prepare(sql){
    assert.match(sql,/FROM holiday_orders LIMIT 1/);
    calls++;
    return {async first(){return {order_reference:"PRIVATE-REFERENCE",customer_email:"private@example.com"};}};
  }};
  const res=await onRequestGet({env:{RN_HOLIDAY_ORDERS_DB:binding,RN_HOLIDAY_CHECKOUT_ENABLED:"false"}});
  assert.equal(res.status,200);
  assert.equal(res.headers.get("cache-control"),"no-store");
  assert.equal(calls,1);
  assert.deepEqual(await res.json(),{checkoutReady:false,ordersDbReady:true,ordersDbStatus:"ready"});
  const absent=await onRequestGet({env:{RN_HOLIDAY_CHECKOUT_ENABLED:"false"}});
  assert.deepEqual(await absent.json(),{checkoutReady:false,ordersDbReady:false,ordersDbStatus:"binding_missing"});
});
