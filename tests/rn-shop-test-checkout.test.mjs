import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createTestCheckout,onRequestGet as readiness} from '../functions/api/shop-test-checkout.js';
import {reconcileTestEvent} from '../functions/api/shop-test-webhook.js';
import {onRequestGet as admin} from '../functions/api/shop-admin-test-checkouts.js';
const origin='https://testbranch.reasonablenoise-catalog-isolated.pages.dev', now=1800000000;
const key='sk_test_synthetic123',secret='whsec_synthetic123',token='synthetic-admin-token-for-tests-only-12345';
const ids=['ginger-snap','spirit-wildcats','ambition-rocket','pandauni-classic','custom-example'];
const items=ids.map(id=>({id,size:'M',color:id==='pandauni-classic'?'Black':'White',qty:1,price_cents:1}));
const attempt='12345678-1234-4123-8123-123456789abc',other='22345678-1234-4123-8123-123456789abc';
function setup(){
 const db=new DatabaseSync(':memory:');
 for(const file of ['rn-universal-catalog.sql','rn-shop-pandauni-v2.sql','rn-shop-orders.sql','rn-shop-test-checkouts.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 db.exec("UPDATE rn_shop_products SET visible=1,availability='in_stock',price_cents=2400");
 db.exec("INSERT INTO rn_shop_products(id,name,collection,mockup_path,price_cents,availability,visible) VALUES('custom-example','Custom Example','Custom','/print-designs/custom-example/product-mockup.webp',3100,'in_stock',1)");
 const binding={prepare(sql){const stmt=db.prepare(sql);function api(args){return {first:async()=>stmt.get(...args)??null,all:async()=>({results:stmt.all(...args)}),run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})};}return {...api([]),bind:(...args)=>api(args)};}};
 const env={RN_SHOP_CATALOG_DB:binding,RN_SHOP_TEST_CHECKOUT_ENABLED:'true',RN_SHOP_TEST_ORIGIN:origin,RN_SHOP_STRIPE_TEST_SECRET_KEY:key,RN_SHOP_TEST_WEBHOOK_SECRET:secret,RN_SHOP_ADMIN_ENABLED:'true',RN_SHOP_ADMIN_TOKEN:token};
 return {db,env};
}
function req(body,site=origin,header=site){return new Request(site+'/api/shop-test-checkout',{method:'POST',headers:{origin:header,'content-type':'application/json'},body:JSON.stringify(body)});}
const payload=(fulfillment='shipping',request_id=attempt)=>({items,fulfillment,request_id});
const fail=()=>{throw Error('Unexpected provider call')};
function fixture(db){
 const calls=[],sessions=new Map();
 const provider=async(url,init)=>{
  assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(init.headers.authorization,'Bearer '+key);
  const params=new URLSearchParams(init.body),ref=params.get('client_reference_id');
  assert.ok(db.prepare('SELECT * FROM rn_shop_test_checkouts WHERE order_reference=?').get(ref),'ledger before provider');
  assert.equal(params.get('line_items[0][price_data][unit_amount]'),'2400');
  assert.equal(params.get('line_items[4][price_data][unit_amount]'),'3100');
  assert.equal(params.get('metadata[order_type]'),'universal_merchandise_test');
  assert.equal(params.get('customer_email'),'checkout-test@example.com');
  assert.equal(init.headers['idempotency-key'],ref);
  if(sessions.has(ref))assert.equal(sessions.get(ref).body,init.body);
  else sessions.set(ref,{body:init.body,id:'cs_test_fixture'+(sessions.size+1)});
  calls.push(params);const id=sessions.get(ref).id;
  return new Response(JSON.stringify({id,object:'checkout.session',livemode:false,mode:'payment',client_reference_id:ref,url:'https://checkout.stripe.com/c/pay/'+id}));
 };
 return {provider,calls,sessions};
}
function event(row,overrides={}){
 return {object:'event',id:'evt_synthetic1',livemode:false,type:'checkout.session.completed',data:{object:{object:'checkout.session',id:row.session_id,livemode:false,mode:'payment',status:'complete',payment_status:'paid',currency:'usd',client_reference_id:row.order_reference,amount_subtotal:row.subtotal_cents,amount_total:row.total_cents,total_details:{amount_shipping:row.shipping_cents,amount_tax:0,amount_discount:0},metadata:{source:'reasonablenoise',order_type:'universal_merchandise_test',order_reference:row.order_reference,fulfillment:row.fulfillment},...overrides}}};
}
async function delivery(env,e,signature=true,t=now){
 const raw=JSON.stringify(e),enc=new TextEncoder();
 const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode(t+'.'+raw))),b=>b.toString(16).padStart(2,'0')).join('');
 return reconcileTestEvent({env,request:new Request(origin+'/api/shop-test-webhook',{method:'POST',headers:{'stripe-signature':'t='+t+',v1='+(signature?sig:'0'.repeat(64))},body:raw})},now);
}
test('fail closed on production, missing configuration, live key, missing ledger and foreign origin',async()=>{
 const {db,env}=setup();try{
  for(const e of [{...env,RN_SHOP_TEST_CHECKOUT_ENABLED:'false'},{...env,RN_SHOP_STRIPE_TEST_SECRET_KEY:'sk_live_synthetic123'},{...env,RN_SHOP_TEST_WEBHOOK_SECRET:''},{...env,RN_SHOP_TEST_ORIGIN:'https://reasonablenoise.com'},{...env,RN_SHOP_CATALOG_DB:null}])assert.equal((await createTestCheckout({env:e,request:req(payload())},fail,now)).status,503);
  const prod='https://reasonablenoise.com';assert.equal((await createTestCheckout({env:{...env,RN_SHOP_TEST_ORIGIN:prod},request:req(payload(),prod)},fail,now)).status,503);
  assert.equal((await createTestCheckout({env,request:req(payload(),origin,'https://foreign.test')},fail,now)).status,403);
  assert.equal((await createTestCheckout({env,request:req({...payload(),request_id:'bad'})},fail,now)).status,400);
  assert.equal((await (await readiness({env,request:new Request(origin)})).json()).enabled,true);
  db.exec('DROP TABLE rn_shop_test_checkouts');
  assert.equal((await (await readiness({env,request:new Request(origin)})).json()).enabled,false);
  assert.equal((await createTestCheckout({env,request:req(payload())},fail,now)).status,503);
 }finally{db.close();}
});
test('mixed catalog, pickup and shipping fixtures, concurrent retries, conflict, signed payment and protected admin',async()=>{
 const {db,env}=setup(),f=fixture(db);try{
  const create=(body=payload())=>createTestCheckout({env,request:req(body)},f.provider,now);
  const pair=await Promise.all([create(),create()]);
  assert.deepEqual(pair.map(r=>r.status),[200,200]);
  const replies=await Promise.all(pair.map(r=>r.json()));assert.deepEqual(replies[0],replies[1]);assert.equal(replies[0].subtotal_cents,12700);assert.equal(replies[0].total_cents,13699);
  assert.equal(f.sessions.size,1);assert.equal(f.calls[0].get('shipping_options[0][shipping_rate_data][fixed_amount][amount]'),'999');
  const retry=await create();assert.deepEqual(await retry.json(),replies[0]);
  assert.equal((await create(payload('pickup'))).status,409);
  const pickup=await create(payload('pickup',other));assert.equal(pickup.status,200);assert.equal((await pickup.json()).total_cents,12700);assert.equal(f.calls.at(-1).has('shipping_address_collection[allowed_countries][0]'),false);
  const row=db.prepare('SELECT * FROM rn_shop_test_checkouts WHERE order_reference=?').get(replies[0].reference);
  assert.equal((await delivery(env,event(row),false)).status,400);
  assert.equal((await delivery(env,event(row),true,now-301)).status,400);
  assert.equal((await delivery(env,{...event(row),livemode:true})).status,400);
  assert.equal((await delivery(env,event(row,{amount_total:1}))).status,400);
  assert.equal((await delivery(env,event(row,{id:'cs_test_wrong'}))).status,503);
  assert.equal((await delivery(env,event(row,{payment_status:'unpaid'}))).status,200);
  assert.equal(db.prepare('SELECT status FROM rn_shop_test_checkouts WHERE order_reference=?').get(row.order_reference).status,'pending');
  const delivered=await Promise.all([delivery(env,event(row)),delivery(env,event(row))]);assert.deepEqual(delivered.map(r=>r.status),[200,200]);
  const responses=await Promise.all(delivered.map(r=>r.json()));assert.equal(responses.filter(x=>x.duplicate).length,1);
  assert.equal(db.prepare('SELECT status FROM rn_shop_test_checkouts WHERE order_reference=?').get(row.order_reference).status,'paid');
  const paidRetry=await create();const paidResult=await paidRetry.json();assert.equal(paidResult.status,'paid');assert.equal('url' in paidResult,false);
  const otherRow=db.prepare('SELECT * FROM rn_shop_test_checkouts WHERE order_reference!=?').get(row.order_reference);
  const expired={...event(otherRow,{status:'expired',payment_status:'unpaid'}),id:'evt_synthetic2',type:'checkout.session.expired'};
  assert.equal((await delivery(env,expired)).status,200);
  assert.equal(db.prepare('SELECT status FROM rn_shop_test_checkouts WHERE order_reference=?').get(otherRow.order_reference).status,'expired');
  assert.equal((await create(payload('pickup',other))).status,409);
  const adminReq=credential=>new Request(origin+'/api/shop-admin-test-checkouts',{headers:{'x-rn-shop-admin-token':credential}});
  assert.equal((await admin({env,request:adminReq('wrong')})).status,401);
  const list=await (await admin({env,request:adminReq(token)})).json();assert.equal(list.orders.length,2);assert.equal(list.test_only,true);assert.equal(list.orders.some(x=>'session_url' in x),false);
  assert.equal(db.prepare('SELECT count(*) AS n FROM rn_shop_orders').get().n,0);
 }finally{db.close();}
});
test('provider interruption uses immutable snapshot and expires uncertain attempts safely',async()=>{
 const {db,env}=setup(),f=fixture(db);try{
  const create=(provider,time=now)=>createTestCheckout({env,request:req(payload())},provider,time);
  assert.equal((await create(fail)).status,502);
  db.exec("UPDATE rn_shop_products SET price_cents=9999,availability='out_of_stock'");
  const recovered=await create(f.provider,now+10);assert.equal(recovered.status,200);assert.equal((await recovered.json()).subtotal_cents,12700);
  assert.equal(db.prepare('SELECT count(*) AS n FROM rn_shop_test_checkouts').get().n,1);
  db.exec("DELETE FROM rn_shop_test_checkouts; UPDATE rn_shop_products SET price_cents=2400,availability='in_stock'; UPDATE rn_shop_products SET price_cents=3100 WHERE id='custom-example'");
  assert.equal((await create(fail)).status,502);
  assert.equal((await create(fail,now+1200)).status,409);
 }finally{db.close();}
});
