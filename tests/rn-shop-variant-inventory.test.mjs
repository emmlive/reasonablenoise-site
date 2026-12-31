import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {onRequestGet as get,onRequestPost as save} from "../functions/api/shop-admin-variant-inventory.js";
import {onRequestGet as feed} from "../functions/api/shop-merchant-feed.js";
import {resolveConfirmation,CONFIRMATION_MS} from "../functions/lib/shop-variant-inventory.js";
import {GENERATED_MOCKUPS} from "../src/utils/shop-generated-mockups.js";
const token="synthetic-inventory-admin-token-123456789";
const base="https://example.test";
const req=(path,body,t=token,origin=base)=>new Request(base+path,{method:body?"POST":"GET",headers:{"x-rn-shop-admin-token":t,"content-type":"application/json",origin},...(body?{body:JSON.stringify(body)}:{})});
test("expiry and malformed timestamps never advertise supply",()=>{
 const now=Date.parse("2026-12-30T12:00:00Z");
 for(const date of ["bad",new Date(now+1).toISOString(),new Date(now-CONFIRMATION_MS).toISOString()])assert.equal(resolveConfirmation({status:"available",confirmed_at:date},now).status,"unconfirmed");
 assert.equal(resolveConfirmation({status:"available",confirmed_at:new Date(now-CONFIRMATION_MS+1).toISOString()},now).status,"available");
});
test("secure per-variant confirmations sync feed; no inferred stock or new orders; old DB safe",async()=>{
 const db=new DatabaseSync(":memory:");
 try{
  const migrate=name=>db.exec(readFileSync(new URL("../migrations/"+name,import.meta.url),"utf8"));
  migrate("rn-universal-catalog.sql");migrate("rn-shop-collections.sql");
  db.exec("UPDATE rn_shop_products SET visible=1,availability='in_stock',price_cents=2400 WHERE id='ambition-rocket'");
  const before=db.prepare("SELECT * FROM rn_shop_products ORDER BY id").all();
  const binding={prepare(sql){const stmt=db.prepare(sql);const bind=args=>({all:async()=>({results:stmt.all(...args)}),first:async()=>stmt.get(...args)??null,run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})});return {...bind([]),bind:(...args)=>bind(args)}}};
  const env={RN_SHOP_ADMIN_ENABLED:"true",RN_SHOP_ADMIN_TOKEN:token,RN_SHOP_CATALOG_DB:binding};
  const read=()=>feed({env,request:req("/api/shop-merchant-feed?format=readiness")}).then(r=>r.json());
  const product="/api/shop-admin-variant-inventory?product=ambition-rocket";
  const body={product_id:"ambition-rocket",size:"M",color:"Cream",status:"available"};
  const post=(b=body,t=token,o=base)=>save({env,request:req("/api/shop-admin-variant-inventory",b,t,o)});
  assert.equal((await read()).inventory_data_available,false);
  assert.equal((await get({env,request:req(product)})).status,503);
  migrate("rn-shop-variant-inventory.sql");migrate("rn-shop-variant-inventory.sql");
  assert.equal((await read()).inventory_data_available,true);
  assert.equal((await read()).unconfirmed_variants,15);
  assert.equal((await get({env,request:req(product,undefined,"wrong")})).status,401);
  assert.equal((await post(body,"wrong")).status,401);
  assert.equal((await post(body,token,"https://foreign.test")).status,403);
  assert.equal((await post({...body,color:"Black"})).status,400);
  assert.equal((await post({...body,status:"in_stock"})).status,400);
  assert.equal((await post({...body,confirmed_at:"2020-01-01"})).status,400);
  assert.equal((await post({...body,product_id:"missing"})).status,404);
  assert.equal((await post()).status,200);
  const rows=(await (await get({env,request:req(product)})).json()).variants;assert.equal(rows.length,15);assert.equal(rows.filter(r=>r.status==="available").length,1);
  let report=await read();assert.equal(report.confirmed_variants,1);assert.equal(report.unconfirmed_variants,14);assert.equal(report.missing_matching_image,0);assert.equal(report.variants.find(v=>v.size==="M"&&v.color==="Cream").availability,"in_stock");
  assert.ok(report.variants.filter(v=>v.size!=="M"||v.color!=="Cream").every(v=>v.availability==="unknown"));
  assert.equal(report.checkout_enabled,false);assert.equal(report.merchant_submission_ready,false);
  assert.equal((await post({...body,status:"unavailable"})).status,200);
  report=await read();assert.equal(report.variants.find(v=>v.size==="M"&&v.color==="Cream").availability,"out_of_stock");
  assert.equal((await post()).status,200);
  db.exec("UPDATE rn_shop_variant_inventory SET confirmed_at='2000-01-01T00:00:00Z'");
  assert.equal((await read()).unconfirmed_variants,15);
  assert.equal((await post()).status,200);db.exec("UPDATE rn_shop_products SET availability='out_of_stock' WHERE id='ambition-rocket'");
  assert.equal((await read()).variants.find(v=>v.size==="M"&&v.color==="Cream").availability,"out_of_stock");
  db.exec("UPDATE rn_shop_products SET availability='in_stock' WHERE id='ambition-rocket'");
  assert.deepEqual(db.prepare("SELECT * FROM rn_shop_products ORDER BY id").all(),before);
 }finally{db.close();}
});
test("all generated images are standalone WebP assets and admin controls remain locked",()=>{
 assert.equal(new Set(GENERATED_MOCKUPS).size,28);
 for(const path of GENERATED_MOCKUPS){const b=readFileSync(new URL("../public"+path,import.meta.url));assert.equal(b.toString("ascii",0,4),"RIFF");assert.equal(b.toString("ascii",8,12),"WEBP");}
 const admin=readFileSync(new URL("../src/pages/admin-shop.astro",import.meta.url),"utf8");
 assert.match(admin,/id="variant-fields" disabled/);assert.match(admin,/function lock\(\)\{clearVariants\(\)/);
});
