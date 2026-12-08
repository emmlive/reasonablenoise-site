import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequestPost} from '../functions/api/shop-admin-catalog.js';
import {onRequestGet} from '../functions/api/shop-catalog.js';
const migration=readFileSync(new URL('../migrations/rn-universal-catalog.sql',import.meta.url),'utf8');
test('migration is idempotent and admin changes persist into public catalog',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec(migration);db.exec(migration);
 assert.equal(db.prepare('SELECT count(*) AS n FROM rn_shop_products').get().n,8);
 const token='synthetic-test-token-not-a-real-secret-123';
 const env={RN_SHOP_ADMIN_TOKEN:token,RN_SHOP_ADMIN_ENABLED:'true',RN_SHOP_CATALOG_DB:{prepare(sql){const stmt=db.prepare(sql);return {all:async()=>({results:stmt.all()}),bind(...args){return {run:async()=>stmt.run(...args)}}}}}};
 async function save(p){const request=new Request('https://example.test/api/shop-admin-catalog',{method:'POST',headers:{origin:'https://example.test','content-type':'application/json','x-rn-shop-admin-token':token},body:JSON.stringify(p)});assert.equal((await onRequestPost({env,request})).status,200);}
 async function catalog(){const r=await onRequestGet({env});assert.equal(r.status,200);return (await r.json()).products;}
 assert.deepEqual(await catalog(),[]);
 const p={id:'ginger-snap',name:'Ginger Snap',collection:'Holiday',price_cents:2400,availability:'in_stock',visible:true};
 await save(p);assert.equal((await catalog())[0].price_cents,2400);
 await save({...p,price_cents:2600,availability:'out_of_stock'});assert.equal((await catalog())[0].price_cents,2600);assert.equal((await catalog())[0].availability,'out_of_stock');
 db.exec(migration);assert.equal((await catalog())[0].price_cents,2600);
 await save({...p,visible:false});assert.deepEqual(await catalog(),[]);
 await save({...p,id:'new-custom-design',collection:'Custom'});assert.equal((await catalog())[0].id,'new-custom-design');
 assert.equal(db.prepare('SELECT count(*) AS n FROM rn_shop_products').get().n,9);
 }finally{db.close();}
});
