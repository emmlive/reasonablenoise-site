import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestGet as readiness,onRequestPost as create} from '../functions/api/shop-orders.js';
import {onRequestGet as retrieve} from '../functions/api/shop-admin-orders.js';
const origin='https://example.test',token='synthetic-admin-token-for-tests-only-12345';
test('integrated draft lifecycle: readiness, authoritative pricing, persistence and authorized retrieval',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
 for(const file of ['rn-universal-catalog.sql','rn-shop-pandauni-v2.sql','rn-shop-orders.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 db.exec("UPDATE rn_shop_products SET visible=1,availability='in_stock',price_cents=2400 WHERE id='pandauni-classic'");
 const binding={prepare(sql){const stmt=db.prepare(sql);function api(args){return {first:async()=>stmt.get(...args)??null,all:async()=>({results:stmt.all(...args)}),run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})};}return {...api([]),bind:(...args)=>api(args)};}};
 const env={RN_SHOP_CATALOG_DB:binding,RN_SHOP_DRAFT_ORDERS_ENABLED:'true',RN_SHOP_ADMIN_ENABLED:'true',RN_SHOP_ADMIN_TOKEN:token};
 const item={id:'pandauni-classic',size:'M',color:'Black',qty:2,price_cents:1};
 const post=(body,e=env,o=origin)=>create({env:e,request:new Request(origin+'/api/shop-orders',{method:'POST',headers:{origin:o,'content-type':'application/json'},body:JSON.stringify(body)})});
 const get=(suffix='',credential=token,e=env)=>retrieve({env:e,request:new Request(origin+'/api/shop-admin-orders'+suffix,{headers:{'x-rn-shop-admin-token':credential}})});
 assert.equal((await (await readiness({env:{}})).json()).enabled,false);
 assert.equal((await (await readiness({env})).json()).enabled,true);
 assert.equal((await post({items:[item],fulfillment:'pickup'},{})).status,503);
 assert.equal((await post({items:[item],fulfillment:'pickup'},env,'https://foreign.test')).status,403);
 assert.equal((await post({items:[item],fulfillment:'invalid'})).status,400);
 const r=await post({items:[item],fulfillment:'pickup'});assert.equal(r.status,201);
 const order=await r.json();assert.equal(order.subtotal_cents,4800);assert.equal(order.status,'draft');assert.equal(order.payment_enabled,false);
 assert.match(order.order_reference,/^RN-SHOP-[A-F0-9]{32}$/);
 assert.equal((await get('','wrong')).status,401);
 assert.equal((await get('',token,{...env,RN_SHOP_ADMIN_ENABLED:'false'})).status,503);
 const list=await (await get()).json();assert.equal(list.orders.length,1);
 const detail=await (await get('?reference='+order.order_reference)).json();assert.equal(detail.order.fulfillment,'pickup');assert.equal(JSON.parse(detail.order.cart_json)[0].unit_cents,2400);
 assert.equal((await get('?reference=invalid')).status,400);
 db.exec("UPDATE rn_shop_products SET availability='out_of_stock' WHERE id='pandauni-classic'");
 assert.equal((await post({items:[item],fulfillment:'shipping'})).status,409);
 assert.equal(db.prepare('SELECT count(*) AS n FROM rn_shop_orders').get().n,1);
 }finally{db.close();}
});
