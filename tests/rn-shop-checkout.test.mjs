import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createHmac} from "node:crypto";
import {onRequestGet as ready,onRequestPost as create} from "../functions/api/shop-checkout.js";
import {onRequestPost as webhook} from "../functions/api/shop-checkout-webhook.js";
import {onRequestGet as admin} from "../functions/api/shop-admin-payments.js";
const origin="https://preview.example.test",secret="whsec_synthetic",token="test-admin-credential-only-1234567890";
test("isolated sandbox checkout, durable idempotency, authoritative pricing and signed fresh payment reconciliation",async()=>{
 const db=new DatabaseSync(":memory:");
 const original=globalThis.fetch;
 try{
 for(const file of ["rn-universal-catalog.sql","rn-shop-pandauni-v2.sql","rn-shop-orders.sql","rn-shop-payments.sql","rn-shop-payments.sql"])db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 db.exec("UPDATE rn_shop_products SET visible=1,availability='in_stock',price_cents=2400 WHERE id='pandauni-classic'");
 const binding={prepare(sql){const stmt=db.prepare(sql);function api(args){return {first:async()=>stmt.get(...args)??null,all:async()=>({results:stmt.all(...args)}),run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})};}return {...api([]),bind:(...args)=>api(args)};}};
 const env={RN_SHOP_CATALOG_DB:binding,RN_SHOP_TEST_CHECKOUT_ENABLED:"true",RN_SHOP_TEST_ORIGIN:origin,RN_SHOP_TEST_STRIPE_KEY:"sk_test_synthetic",RN_SHOP_TEST_WEBHOOK_SECRET:secret,RN_SHOP_TEST_PICKUP_TAX_RATE:"txr_synthetic",RN_SHOP_TEST_PRODUCT_TAX_CODE:"txcd_12345678",RN_SHOP_TEST_TAX_APPROVED:"true",RN_SHOP_ADMIN_ENABLED:"true",RN_SHOP_ADMIN_TOKEN:token};
 const id="12345678-1234-4123-8123-123456789abc",id2="22345678-1234-4123-8123-123456789abc";
 const item={id:"pandauni-classic",size:"M",color:"Black",qty:2,price_cents:1};
 const post=(over={},e=env,o=origin)=>create({env:e,request:new Request(origin+"/api/shop-checkout",{method:"POST",headers:{origin:o,"content-type":"application/json"},body:JSON.stringify({items:[item],fulfillment:"shipping",request_id:id,...over})})});
 const get=(e=env)=>ready({env:e,request:new Request(origin+"/api/shop-checkout")});
 let calls=0,reads=0,fail=true,fresh={},storedParams,early=false;
 const sessions=new Map();
 const event=(s,type="checkout.session.completed",eid="evt_abc")=>({object:"event",id:eid,livemode:false,type,data:{object:s}});
 const deliver=(ev,signature=true,e=env)=>{const raw=JSON.stringify(ev),t=Math.floor(Date.now()/1000),h=createHmac("sha256",secret).update(t+"."+raw).digest("hex");return webhook({env:e,request:new Request(origin+"/api/shop-checkout-webhook",{method:"POST",headers:{"stripe-signature":signature?"t="+t+",v1="+h:"invalid"},body:raw})});};
 globalThis.fetch=async(url,options)=>{
 assert.match(url,/^https:\/\/api.stripe.com\/v1\/checkout\/sessions/);
 assert.equal(options.headers.authorization,"Bearer sk_test_synthetic");
 if(options.method==="GET"){reads++;return Response.json(fresh);}
 calls++;const p=new URLSearchParams(options.body),ref=p.get("client_reference_id");assert.equal(options.headers["idempotency-key"],ref);
 assert.ok(db.prepare("SELECT reference FROM rn_shop_payments WHERE reference=?").get(ref));assert.equal(p.get("line_items[0][price_data][unit_amount]"),"2400");
 assert.equal(p.get("line_items[0][price_data][tax_behavior]"),"exclusive");
 if(p.get("metadata[fulfillment]")==="shipping"){
 assert.equal(p.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"),"999");assert.equal(p.get("shipping_address_collection[allowed_countries][0]"),"US");assert.equal(p.get("automatic_tax[enabled]"),"true");
 if(fail){storedParams=options.body;fail=false;throw Error("simulated timeout");}assert.equal(options.body,storedParams);
 }else{assert.equal(p.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"),null);assert.equal(p.get("line_items[0][tax_rates][0]"),"txr_synthetic");}
 const s={id:"cs_test_"+ref.slice(-4)+p.get("metadata[fulfillment]"),object:"checkout.session",livemode:false,mode:"payment",currency:"usd",client_reference_id:ref,url:"https://checkout.stripe.com/c/pay/synthetic",metadata:{source:"reasonablenoise",order_type:"universal_merchandise_test",order_reference:ref,fulfillment:p.get("metadata[fulfillment]")}};
 sessions.set(ref,s);
 if(early){fresh={...s,status:"complete",payment_status:"paid",amount_subtotal:4800,amount_total:5100,total_details:{amount_shipping:0,amount_tax:300,amount_discount:0},customer_details:{email:"synthetic@example.test"}};assert.equal((await deliver(event(s))).status,200);}
 return Response.json(s);
 };
 assert.equal((await (await get()).json()).enabled,true);
 for(const e of [{...env,RN_SHOP_TEST_STRIPE_KEY:"sk_live_synthetic"},{...env,RN_SHOP_TEST_CHECKOUT_ENABLED:"false"},{...env,RN_SHOP_TEST_TAX_APPROVED:"false"}]){assert.equal((await post({},e)).status,503);assert.equal((await (await get(e)).json()).enabled,false);}
 assert.equal((await post({},env,"https://foreign.test")).status,403);
 assert.equal((await post({items:[{...item,qty:13}]})).status,400);assert.equal(calls,0);
 assert.equal((await post()).status,503);assert.equal(calls,1);
 const r=await post();assert.equal(r.status,200);const order=await r.json();assert.equal(calls,2);assert.equal(order.test_mode,true);
 assert.deepEqual(await (await post()).json(),order);assert.equal(calls,2);
 assert.equal((await post({fulfillment:"pickup"})).status,409);
 const s=sessions.get(order.reference);
 fresh={...s,status:"complete",payment_status:"paid",amount_subtotal:4800,amount_total:6099,total_details:{amount_shipping:999,amount_tax:300,amount_discount:0},automatic_tax:{status:"complete"},customer_details:{email:"synthetic@example.test"},collected_information:{shipping_details:{address:{country:"US"}}}};
 assert.equal((await deliver(event(s),false)).status,400);assert.equal(reads,0);
 assert.equal((await deliver(event({...s,metadata:{order_type:"holiday_shirt"}}))).status,200);assert.equal(reads,0);
 fresh.amount_total=1;assert.equal((await deliver(event(s))).status,503);fresh.amount_total=6099;
 assert.equal((await deliver(event(s))).status,200);
 const row=db.prepare("SELECT * FROM rn_shop_payments WHERE reference=?").get(order.reference);assert.equal(row.status,"paid");assert.equal(row.total_cents,6099);assert.equal(row.session_id,s.id);
 assert.equal((await (await deliver(event(s))).json()).duplicate,true);
 fresh={...s,status:"complete",payment_status:"unpaid"};assert.equal((await deliver(event(s,"checkout.session.async_payment_failed","evt_old"))).status,200);
 assert.equal(db.prepare("SELECT status FROM rn_shop_payments WHERE reference=?").get(order.reference).status,"paid");
 assert.equal((await (await post()).json()).status,"paid");assert.equal(calls,2);
 early=true;const p=await post({fulfillment:"pickup",request_id:id2});assert.equal(p.status,200);assert.equal((await p.json()).status,"paid");
 const list=e=>admin({env,request:new Request(origin+"/api/shop-admin-payments",{headers:{"x-rn-shop-admin-token":e}})});
 assert.equal((await list("wrong")).status,401);const result=await (await list(token)).json();assert.equal(result.orders.length,2);assert.equal(result.orders[0].customer_json,undefined);assert.equal(result.orders[0].checkout_url,undefined);
 assert.equal(db.prepare("SELECT count(*) AS n FROM rn_shop_orders").get().n,0);
 db.exec("UPDATE rn_shop_products SET availability='out_of_stock'");assert.equal((await post({request_id:"32345678-1234-4123-8123-123456789abc"})).status,409);
 }finally{globalThis.fetch=original;db.close();}
});
test("storefront and admin keep test checkout distinct from manual order and legacy routes",()=>{
 const shop=readFileSync(new URL("../src/pages/shop.astro",import.meta.url),"utf8");
 const adminPage=readFileSync(new URL("../src/pages/admin-shop.astro",import.meta.url),"utf8");
 assert.match(shop,/<div id="checkout-controls" hidden>/);
 assert.match(shop,/checkoutReady=d\?\.enabled===true&&d\?\.test_mode===true/);
 assert.match(shop,/id="request-order"/);
 assert.match(shop,/Payment must be verified by the secure webhook/);
 assert.match(adminPage,/Sandbox records only\. Do not fulfill\./);
 assert.match(adminPage,/paymentList\.replaceChildren\(\);paymentStatus\.textContent="";/);
});
