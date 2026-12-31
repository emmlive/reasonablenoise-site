import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {buildMerchantDraft} from "../functions/lib/shop-merchant-feed.js";
import {onRequestGet,onRequestPost} from "../functions/api/shop-merchant-feed.js";
import {parseShopVariantLink,shopVariantPath} from "../src/utils/shop-feed-variants.js";
const product=(id,collection="PandaUni",availability="in_stock",price_cents=2400)=>({id,name:id,collection,availability,price_cents,mockup_path:"/print-designs/"+id+"/product-mockup.webp"});
const request=(query="")=>new Request("https://example.test/api/shop-merchant-feed"+query);
test("stable per-variant identifiers, exact images, exclusive dollar price and conservative stock",()=>{
 const {records,variants}=buildMerchantDraft([product("pandauni-kindness"),product("pandauni-classic"),product("ambition-rocket","Future","out_of_stock")]);
 assert.equal(variants.length,35);assert.equal(records.length,35);assert.equal(new Set(variants.map(v=>v.item_id)).size,35);
 for(const r of records){
  assert.equal(r.price,"24.00 USD");assert.equal(r.is_eligible_search,false);assert.equal(r.is_eligible_checkout,false);assert.equal(r.is_ads_eligible,false);
  assert.equal(new URL(r.url).origin,"https://reasonablenoise.com");assert.equal(new URL(r.image_url).origin,"https://reasonablenoise.com");
  assert.deepEqual(parseShopVariantLink(new URL(r.url).searchParams),{id:r.group_id.slice(3),size:r.variant_dict.size,color:r.variant_dict.color});
  assert.equal(r.availability,r.group_id==="rn-ambition-rocket"?"out_of_stock":"unknown");
 }
 assert.equal(records.find(r=>r.item_id==="rn-pandauni-kindness-black-m").image_url,"https://reasonablenoise.com/print-designs/pandauni-kindness/mockup-black.webp");
 assert.equal(records.find(r=>r.item_id==="rn-pandauni-classic-white-m").image_url,"https://reasonablenoise.com/print-designs/pandauni-classic/mockup-white.webp");
 assert.equal(variants.find(v=>v.item_id==="rn-pandauni-classic-black-m").image_url,"https://reasonablenoise.com/print-designs/pandauni-classic/mockup-black.webp");
 assert.ok(buildMerchantDraft([product("future-new-product","Future")]).variants.every(v=>v.blockers.includes("matching_image_missing")));
 assert.equal(buildMerchantDraft([product("pandauni-kindness","PandaUni","unconfirmed",null)]).records.length,0);
 assert.equal(buildMerchantDraft([product("pandauni-kindness","PandaUni","unconfirmed",2599)]).records[0].price,"25.99 USD");
});
test("malformed or duplicated catalog fails closed; variant inputs are allowlisted",()=>{
 for(const bad of [{...product("x"),mockup_path:"https://evil.test/p"},{...product("x"),name:""},{...product("x"),availability:"paid"}])assert.throws(()=>buildMerchantDraft([bad]));
 assert.throws(()=>buildMerchantDraft([product("x"),product("x")]));
 assert.deepEqual(parseShopVariantLink(new URL("https://example.test"+shopVariantPath("ambition-rocket","XL","Heather gray")).searchParams),{id:"ambition-rocket",size:"XL",color:"Heather gray"});
 for(const q of ["product=x&size=M","product=x&size=M&color=Red","product=x&size=M&size=L&color=White","product=../x&size=M&color=White","product=x&size=100&color=White"])assert.equal(parseShopVariantLink(new URLSearchParams(q)),null);
});
test("D1 updates immediately synchronize, closed/hidden products excluded, endpoints read only",async()=>{
 const db=new DatabaseSync(":memory:");
 try{
  for(const file of ["rn-universal-catalog.sql","rn-shop-collections.sql"])db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
  db.exec("UPDATE rn_shop_products SET visible=0; UPDATE rn_shop_products SET visible=1, price_cents=2400, availability='in_stock' WHERE id IN ('ambition-rocket','ginger-snap'); UPDATE rn_shop_collections SET mode='closed' WHERE collection='Holiday'");
  const env={RN_SHOP_CATALOG_DB:{prepare(sql){const stmt=db.prepare(sql);return {all:async()=>({results:stmt.all()}),first:async()=>stmt.get()}}}};
  const get=async(query="")=>onRequestGet({request:request(query),env});
  let response=await get("?format=readiness");assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"no-store");assert.equal(response.headers.get("x-robots-tag"),"noindex, nofollow");
  let data=await response.json();assert.equal(data.catalog_products,1);assert.equal(data.variant_count,15);assert.equal(data.draft_rows,15);assert.equal(data.merchant_submission_ready,false);
  assert.ok(data.variants.every(v=>v.product_id==="ambition-rocket"));
  db.exec("UPDATE rn_shop_products SET price_cents=2799,availability='out_of_stock' WHERE id='ambition-rocket'");
  response=await get();assert.match(response.headers.get("content-type"),/ndjson/);
  const rows=(await response.text()).trim().split("\n").map(JSON.parse);assert.equal(rows.length,15);assert.ok(rows.every(r=>r.price==="27.99 USD"&&r.availability==="out_of_stock"&&!r.is_eligible_checkout));
  db.exec("UPDATE rn_shop_products SET visible=0");assert.equal(await (await get()).text(),"");
  db.exec("DELETE FROM rn_shop_collections WHERE collection='Holiday'");assert.equal((await get()).status,503);
 }finally{db.close();}
 assert.equal((await onRequestGet({request:request(),env:{}})).status,503);
 assert.equal((await onRequestGet({request:request("?format=bad"),env:{}})).status,400);
 assert.equal(onRequestPost().status,405);
});

