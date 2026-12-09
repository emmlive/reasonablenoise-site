import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet,onRequestPost} from '../functions/api/shop-admin-catalog.js';
const token='synthetic-test-token-not-a-real-secret-123';
const origin='https://example.test';
const product={id:'ginger-snap',name:'Ginger Snap',collection:'Holiday',price_cents:2400,availability:'in_stock',visible:true};
function setup(){let writes=[];const env={RN_SHOP_ADMIN_TOKEN:token,RN_SHOP_ADMIN_ENABLED:'true',RN_SHOP_CATALOG_DB:{prepare(sql){return {all:async()=>({results:[]}),bind(...args){return {run:async()=>writes.push({sql,args})}}}}}};return {env,writes};}
function req(method='GET',p=product,key=token,site=origin){return new Request(origin+'/api/shop-admin-catalog',{method,headers:{'x-rn-shop-admin-token':key,'content-type':'application/json',origin:site},...(method==='POST'?{body:JSON.stringify(p)}:{})});}
test('rejects wrong credentials without writes',async()=>{const {env,writes}=setup();assert.equal((await onRequestGet({env,request:req('GET',product,'bad')})).status,401);assert.equal((await onRequestPost({env,request:req('POST',product,'bad')})).status,401);assert.equal(writes.length,0);});
test('requires explicit enablement',async()=>{const {env,writes}=setup();delete env.RN_SHOP_ADMIN_ENABLED;assert.equal((await onRequestPost({env,request:req('POST')})).status,503);assert.equal(writes.length,0);});
test('rejects cross origin and invalid price',async()=>{const {env,writes}=setup();assert.equal((await onRequestPost({env,request:req('POST',product,token,'https://other.test')})).status,403);assert.equal((await onRequestPost({env,request:req('POST',{...product,price_cents:null})})).status,400);assert.equal(writes.length,0);});
test('authorized read and parameterized save',async()=>{const {env,writes}=setup();assert.equal((await onRequestGet({env,request:req()})).status,200);assert.equal((await onRequestPost({env,request:req('POST')})).status,200);assert.equal(writes.length,1);assert.match(writes[0].sql,/ON CONFLICT/);assert.deepEqual(writes[0].args,['ginger-snap','Ginger Snap','Holiday','/print-designs/ginger-snap/product-mockup.webp',2400,'in_stock',1]);});
