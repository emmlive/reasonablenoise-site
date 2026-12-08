import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { onRequestPost as checkout } from "../functions/api/holiday-checkout.js";
import { onRequestPost as webhook } from "../functions/api/holiday-stripe-webhook.js";

// Exercise the real SQL statements against a disposable SQLite database.
// Cloudflare D1 uses SQLite. No production data, network, or Stripe secrets.
const migration = readFileSync(new URL("../migrations/rn-holiday-orders-isolated.sql",import.meta.url),"utf8");
const fulfillmentMigration = readFileSync(new URL("../migrations/rn-holiday-fulfillment-additive-20261207.sql",import.meta.url),"utf8");
function fixture() {
 const sqlite = new DatabaseSync(":memory:");
 sqlite.exec(migration);
 sqlite.exec(fulfillmentMigration);
 return {
  sqlite,
  prepare(sql) {
   const statement=sqlite.prepare(sql);
   return {
    async first(){return statement.get() || null;},
    bind(...params) {return {
     async run(){ const r=statement.run(...params);return {meta:{changes:Number(r.changes)}}; },
     async first(){return statement.get(...params)||null;}
    };}
   };
  },
  close(){sqlite.close();}
 };
}
function liveEnv(db) { return {
 STRIPE_SECRET_KEY:"sk_live_fixture123",
 SITE_URL:"https://reasonablenoise.com",
 RN_HOLIDAY_CHECKOUT_ENABLED:"true",
 RN_HOLIDAY_LIVE_CHECKOUT_ENABLED:"true",
 RN_HOLIDAY_LIVE_RELEASE_VERIFIED:"true",
 RN_HOLIDAY_INVENTORY_APPROVED:"true",
 RN_HOLIDAY_FULFILLMENT_APPROVED:"true",
 RN_HOLIDAY_TAX_APPROVED:"true",
 RN_HOLIDAY_WEBHOOK_SECRET:"whsec_fixture123",
 RN_HOLIDAY_ORDERS_DB:db
};}
const items=[{id:"reindeer",size:"M",color:"white",quantity:2}];
function request() {return new Request("https://reasonablenoise.com/api/holiday-checkout",{
 method:"POST",headers:{origin:"https://reasonablenoise.com","content-type":"application/json"},
 body:JSON.stringify({items})
});}
function paidEvent(reference,sessionId) {return {
 id:"evt_fixture123",object:"event",livemode:true,type:"checkout.session.completed",
 data:{object:{
  id:sessionId,object:"checkout.session",mode:"payment",payment_status:"paid",
  currency:"usd",amount_subtotal:4800,amount_total:5799,
  client_reference_id:reference,
  metadata:{source:"reasonablenoise",order_type:"holiday_shirt",order_reference:reference},
  customer_details:{email:"example@example.com",phone:"+13125550011"},
  collected_information:{shipping_details:{
    name:"Holiday Customer",
    address:{line1:"123 Example St",line2:"Unit 4",city:"Plainfield",state:"IL",postal_code:"60544",country:"US"}
  }},
  total_details:{amount_tax:0,amount_shipping:999},
  payment_intent:"pi_fixture123"
 }}
};}
function signed(event) {
 const timestamp=Math.floor(Date.now()/1000),body=JSON.stringify(event);
 const signature=createHmac("sha256","whsec_fixture123").update(timestamp+"."+body).digest("hex");
 return new Request("https://reasonablenoise.com/api/holiday-stripe-webhook",{
 method:"POST",body,headers:{"stripe-signature":'t='+timestamp+',v1='+signature}
 });
}
test("D1 migration creates isolated constrained holiday order table",()=>{
 const db=fixture();
 try {
  assert.throws(()=>db.sqlite.prepare("INSERT INTO holiday_orders (order_reference,cart_json,expected_subtotal_cents) VALUES (?,?,?)").run("bad","[]",5),/CHECK constraint/);
  assert.deepEqual(db.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='holiday_orders'").all().map(x=>x.name),["holiday_orders"]);
 } finally {db.close();}
});
test("real SQLite: paid session writes once, replay is idempotent, sticker source excluded",async()=>{
 const db=fixture();
 const originalFetch=globalThis.fetch;
 try {
  globalThis.fetch=async(_url,init)=>{
   const p=new URLSearchParams(init.body);
   assert.equal(p.get("automatic_tax[enabled]"),"true");
   return new Response(JSON.stringify({id:"cs_live_fixture123",url:"https://checkout.stripe.com/c/pay/cs_live_fixture123"}),{status:200});
  };
  const response=await checkout({request:request(),env:liveEnv(db)});
  assert.equal(response.status,200);
  const row=db.sqlite.prepare("SELECT * FROM holiday_orders").get();
  assert.equal(row.status,"pending");
  assert.equal(row.session_id,"cs_live_fixture123");
  assert.equal(row.expected_subtotal_cents,4800);
  assert.deepEqual(JSON.parse(row.cart_json),items);
  const event=paidEvent(row.order_reference,row.session_id);
  assert.equal((await webhook({request:signed(event),env:liveEnv(db)})).status,200);
  assert.equal((await webhook({request:signed(event),env:liveEnv(db)})).status,200);
  const settled=db.sqlite.prepare("SELECT * FROM holiday_orders").get();
  assert.equal(settled.status,"paid");
  assert.equal(settled.event_id,"evt_fixture123");
  assert.equal(settled.amount_total_cents,5799);
  assert.equal(settled.customer_email,"example@example.com");
  assert.equal(settled.customer_phone,"+13125550011");
  assert.equal(settled.shipping_name,"Holiday Customer");
  assert.deepEqual(JSON.parse(settled.shipping_address_json),{
    line1:"123 Example St",line2:"Unit 4",city:"Plainfield",state:"IL",postal_code:"60544",country:"US"
  });
  assert.equal(settled.amount_tax_cents,0);
  assert.equal(settled.amount_shipping_cents,999);
  assert.equal(settled.payment_intent_id,"pi_fixture123");
  assert.equal(settled.fulfillment_status,"manual_review");
  const forged=structuredClone(event);forged.data.object.metadata.order_type="sticker_order";
  assert.equal((await webhook({request:signed(forged),env:liveEnv(db)})).status,200);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM holiday_orders").get().n,1);
 }finally{globalThis.fetch=originalFetch;db.close();}
});
test("D1 ledger rejects mismatched paid subtotal and keeps order pending",async()=>{
 const db=fixture();
 try{
  const reference="RNH-0123456789ABCDEF";
  db.sqlite.prepare("INSERT INTO holiday_orders (order_reference,session_id,cart_json,expected_subtotal_cents) VALUES (?,?,?,?)")
   .run(reference,"cs_live_fixture123",JSON.stringify(items),4800);
  const event=paidEvent(reference,"cs_live_fixture123");event.data.object.amount_subtotal=2400;
  assert.equal((await webhook({request:signed(event),env:liveEnv(db)})).status,503);
  assert.equal(db.sqlite.prepare("SELECT status FROM holiday_orders").get().status,"pending");
 }finally{db.close();}
});
test("D1 schema prevents duplicate order references and reused Stripe sessions",()=>{
 const db=fixture();
 try{
  const statement=db.sqlite.prepare("INSERT INTO holiday_orders (order_reference,session_id,cart_json,expected_subtotal_cents) VALUES (?,?,?,?)");
  statement.run("RNH-0123456789ABCDEF","cs_live_unique1","[]",2400);
  assert.throws(()=>statement.run("RNH-0123456789ABCDEF","cs_live_unique2","[]",2400),/UNIQUE constraint/);
  assert.throws(()=>statement.run("RNH-ABCDEF0123456789","cs_live_unique1","[]",2400),/UNIQUE constraint/);
 }finally{db.close();}
});

test("paid event without a complete shipping address is stored but held from fulfillment",async()=>{
 const db=fixture();
 try {
  const reference="RNH-0123456789ABCDEF";
  db.sqlite.prepare("INSERT INTO holiday_orders (order_reference,session_id,cart_json,expected_subtotal_cents) VALUES (?,?,?,?)")
   .run(reference,"cs_live_fixture123",JSON.stringify(items),4800);
  const event=paidEvent(reference,"cs_live_fixture123");
  delete event.data.object.collected_information;
  assert.equal((await webhook({request:signed(event),env:liveEnv(db)})).status,200);
  const row=db.sqlite.prepare("SELECT status, shipping_address_json, fulfillment_status FROM holiday_orders").get();
  assert.equal(row.status,"paid");
  assert.equal(row.shipping_address_json,null);
  assert.equal(row.fulfillment_status,"needs_shipping_review");
 }finally{db.close();}
});
test("new fulfillment fields are required before hosted live checkout is ready",async()=>{
 const db=fixture();
 try {
  db.sqlite.exec("DROP TABLE holiday_orders");
  db.sqlite.exec(migration); // Old schema exists, but additive fulfillment migration was not run.
  const {onRequestGet}=await import("../functions/api/holiday-checkout.js");
  const ready=await onRequestGet({env:liveEnv(db)});
  assert.equal((await ready.json()).checkoutReady,false);
 }finally{db.close();}
});
