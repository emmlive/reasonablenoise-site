import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {applyAiApparelHandoff,parseAiApparelHandoff,buildAiApparelServices} from "../src/utils/ai-apparel-handoff.js";
import {onRequest} from "../functions/api/ai-apparel-services.js";
import {AI_GARMENTS,aiGarmentFromQuery} from "../src/utils/ai-design-quote.js";
const read = p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const params = (extra="")=>new URLSearchParams("topic=dtf&garment=hoodie&source=ai-agent"+extra);

test("discovery enumerates exactly the three real custom services, quote only",()=>{
 const result=buildAiApparelServices();
 assert.deepEqual(result.services.map(s=>s.id),AI_GARMENTS.map(s=>s.id));
 for(const s of result.services){
  const u=new URL(s.quote_url);
  assert.equal(u.origin,"https://reasonablenoise.com");
  assert.equal(u.pathname,"/contact");
  assert.equal(aiGarmentFromQuery(u.searchParams).id,s.id);
  assert.equal(u.searchParams.get("source"),"ai-agent");
  assert.equal(s.price,null);assert.equal(s.availability,"requires_confirmation");
 }
 assert.equal(result.payment.online_checkout_enabled,false);
 assert.equal(result.payment.collected_at_quote,false);
 assert.equal(result.merchant_platform_integration,false);
 assert.equal(result.handoff.customer_review_required,true);
 assert.equal(result.handoff.automatic_submission_supported,false);
 assert.equal(result.artwork.max_bytes,15*1024*1024);
});

test("valid preferences map only to editable fields already present in secure contact form",()=>{
 const form={elements:Object.fromEntries(["dtfQuantity","dtfShirtColor","dtfPrintPlacement","dtfShirtSource","message","name","email","phone","artwork"].map(k=>[k,{value:""}]))};
 assert.equal(applyAiApparelHandoff(form,params("&quantity=12&color=black&placement=left-chest&size=XL&fulfillment=shipping&garment_source=own")),true);
 assert.deepEqual(Object.fromEntries(Object.entries(form.elements).map(([k,v])=>[k,v.value])),{
  dtfQuantity:"12",dtfShirtColor:"Black",dtfPrintPlacement:"Left chest",dtfShirtSource:"Customer brings shirts",message:"Preferred size: XL\nPreferred fulfillment: US shipping",name:"",email:"",phone:"",artwork:""
 });
});
test("invalid, duplicate and injection values cannot populate fields or select another workflow",()=>{
 for(const q of ["topic=merchandise&garment=hoodie&source=ai-agent","topic=dtf&garment=hoodie&garment=t-shirt&source=ai-agent","topic=dtf&garment=hoodie&source=other","topic=dtf&topic=other&garment=hoodie&source=ai-agent","topic=dtf&garment=hoodie&source=ai-agent&source=ai-agent"]){
  assert.equal(parseAiApparelHandoff(new URLSearchParams(q)),null);
 }
 for(const q of ["&quantity=0","&quantity=10000","&quantity=1e2","&quantity=01","&quantity=2&quantity=3","&color=__proto__","&placement=%3Cscript%3E","&size=constructor","&fulfillment=https%3A%2F%2Fevil.test","&garment_source=constructor","&name=A&email=test%40example.com&message=arbitrary&artwork=https%3A%2F%2Fevil.test&payment=1"]){
  assert.deepEqual(parseAiApparelHandoff(params(q)),{fields:{},notes:""});
 }
});
test("does not overwrite customer message or submit / fetch anything",()=>{
 const form={elements:{message:{value:"Customer notes"},dtfQuantity:{value:""}},submit(){throw Error("never submit")}};
 assert.equal(applyAiApparelHandoff(form,params("&size=M&quantity=2")),true);
 assert.equal(form.elements.message.value,"Customer notes");
 assert.equal(form.elements.dtfQuantity.value,"2");
 assert.equal(applyAiApparelHandoff(form,new URLSearchParams("topic=dtf&garment=t-shirt")),false);
});
test("manifest is read-only; writes rejected; no input reflected",async()=>{
 const url="https://reasonablenoise.com/api/ai-apparel-services?email=secret%40example.com";
 const get=onRequest({request:new Request(url)});
 assert.equal(get.status,200);assert.match(get.headers.get("content-type"),/application\/json/);
 assert.equal(get.headers.get("x-content-type-options"),"nosniff");
 const json=await get.json();assert.deepEqual(json,buildAiApparelServices());assert.doesNotMatch(JSON.stringify(json),/secret/);
 const head=onRequest({request:new Request(url,{method:"HEAD"})});assert.equal(await head.text(),"");
 for(const method of ["POST","PUT","PATCH","DELETE","OPTIONS"]){
  const r=onRequest({request:new Request(url,{method})});assert.equal(r.status,405);assert.equal(r.headers.get("allow"),"GET, HEAD");
 }
});
test("discovery links visible and existing secure quote workflow unchanged",()=>{
 const landing=read("src/pages/print-your-ai-design.astro");
 assert.match(landing,/rel="alternate" type="application\/json" href="\/api\/ai-apparel-services"/);
 assert.match(read("public/llms.txt"),/https:\/\/reasonablenoise\.com\/api\/ai-apparel-services/);
 const page=read("src/pages/contact.astro");
 assert.match(page,/applyAiApparelHandoff\(form, params\)/);
 for(const field of ["dtfQuantity","dtfShirtColor","dtfPrintPlacement","dtfShirtSource","message"])assert.match(page,new RegExp('name="'+field+'"'));
 assert.match(page,/action: "dtf_artwork"/);
 assert.match(page,/fetch\("\/api\/contact"/);
 assert.match(page,/event.preventDefault\(\)/);
});
