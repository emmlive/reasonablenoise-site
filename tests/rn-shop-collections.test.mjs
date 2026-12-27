import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readCollections,validCollectionPolicy,collectionIsOpen} from '../functions/lib/shop-collections.js';
import {onRequestGet as catalog} from '../functions/api/shop-catalog.js';
import {onRequestPost as quote} from '../functions/api/shop-quote.js';
import {onRequestGet as adminGet,onRequestPost as adminSave} from '../functions/api/shop-admin-collections.js';
import {onRequestPost as holiday} from '../functions/api/holiday-checkout.js';
const sql=readFileSync(new URL('../migrations/rn-shop-collections.sql',import.meta.url),'utf8');
const origin='https://example.test',token='synthetic-collection-admin-token-123456';
const open={collection:'Holiday',mode:'open',starts_on:null,ends_on:null};
const scheduled={...open,mode:'scheduled',starts_on:'2026-12-25',ends_on:'2026-12-26'};
test('Central calendar boundaries, leap dates, invalid policies',()=>{
 assert.equal(collectionIsOpen(scheduled,new Date('2026-12-25T05:59:59Z')),false);
 assert.equal(collectionIsOpen(scheduled,new Date('2026-12-25T06:00:00Z')),true);
 assert.equal(collectionIsOpen(scheduled,new Date('2026-12-27T05:59:59Z')),true);
 assert.equal(collectionIsOpen(scheduled,new Date('2026-12-27T06:00:00Z')),false);
 assert.equal(collectionIsOpen({...scheduled,starts_on:'2026-07-04',ends_on:'2026-07-04'},new Date('2026-07-04T05:00:00Z')),true);
 for(const p of [{...scheduled,starts_on:'2026-02-30'},{...scheduled,ends_on:'2026-12-24'},{...open,ends_on:'2026-12-26'},{...open,collection:'all'},{...open,mode:'unknown'}])assert.equal(validCollectionPolicy(p),false);
 assert.equal(validCollectionPolicy({...scheduled,starts_on:'2028-02-29',ends_on:'2028-02-29'}),true);
});
test('integrated collection lifecycle; migration preserves product and policy; stale checkout blocked',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec(readFileSync(new URL('../migrations/rn-universal-catalog.sql',import.meta.url),'utf8'));db.exec(sql);
 db.exec("UPDATE rn_shop_products SET visible=1,availability='in_stock',price_cents=2400 WHERE id IN ('ginger-snap','ambition-rocket')");
 const before=db.prepare('SELECT * FROM rn_shop_products ORDER BY id').all();
 const binding={prepare(s){const stmt=db.prepare(s);const api=args=>({all:async()=>({results:stmt.all(...args)}),first:async()=>stmt.get(...args)??null,run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})});return {...api([]),bind:(...args)=>api(args)};}};
 const env={RN_SHOP_CATALOG_DB:binding,RN_SHOP_ADMIN_ENABLED:'true',RN_SHOP_ADMIN_TOKEN:token,RN_HOLIDAY_CHECKOUT_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic',SITE_URL:origin};
 const req=(path,body,t=token,o=origin)=>new Request(origin+path,{method:body?'POST':'GET',headers:{origin:o,'content-type':'application/json','x-rn-shop-admin-token':t},...(body?{body:JSON.stringify(body)}:{})});
 const save=(p,t=token,o=origin)=>adminSave({env,request:req('/api/shop-admin-collections',p,t,o)});
 const get=()=>catalog({env});
 const item={id:'ginger-snap',size:'M',color:'White',qty:1};
 const q=()=>quote({env,request:req('/api/shop-quote',{items:[item]})});
 assert.equal((await readCollections(binding)).length,5);
 assert.equal((await adminGet({env,request:req('/api/shop-admin-collections',null,'wrong')})).status,401);
 assert.equal((await save({...open,mode:'closed'},'wrong')).status,401);
 assert.equal((await save({...open,mode:'closed'},token,'https://foreign.test')).status,403);
 assert.equal((await save({...scheduled,ends_on:'2026-01-01'})).status,400);
 assert.equal((await q()).status,200);
 assert.equal((await save({...open,mode:'closed'})).status,200);
 db.exec(sql);
 const closed=await (await get()).json();assert.equal(closed.collections.find(c=>c.collection==='Holiday').open,false);
 assert.equal(closed.products.some(p=>p.collection==='Holiday'),false);
 assert.equal(closed.products.some(p=>p.collection==='Future'),true);
 assert.equal((await q()).status,409);
 const oldFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('unexpected');};
 try{assert.equal((await holiday({env,request:req('/api/holiday-checkout',{items:[{id:'bear',size:'M',color:'white',quantity:1}]})})).status,409);assert.equal(calls,0);}finally{globalThis.fetch=oldFetch;}
 assert.deepEqual(db.prepare('SELECT * FROM rn_shop_products ORDER BY id').all(),before);
 assert.equal((await save(open)).status,200);assert.equal((await q()).status,200);
 db.exec("DELETE FROM rn_shop_collections WHERE collection='Holiday'");
 assert.equal((await get()).status,503);assert.equal((await q()).status,503);
 }finally{db.close();}
});
test('storefront and admin controls use collection policy before showing ordering UI',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const shop=read('src/pages/shop.astro'),legacy=read('src/pages/holiday-shirts.astro'),admin=read('src/pages/admin-shop.astro');
 assert.match(shop,/class="panda-hero" hidden/);
 assert.match(shop,/data-filter=\{c\} hidden=\{c!=="All"\}/);
 assert.match(shop,/!open.has\(p.collection\)/);
 assert.match(legacy,/id="collection" data-holiday-content hidden/);
 assert.match(legacy,/if\(!await checkHoliday\(\)\)return/);
 assert.match(admin,/id="collection-fields" disabled/);
 assert.match(admin,/Central Time/);
 assert.match(admin,/fetch\("\/api\/shop-admin-collections"/);
});
