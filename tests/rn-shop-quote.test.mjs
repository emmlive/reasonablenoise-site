import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestPost} from '../functions/api/shop-quote.js';
const origin='https://example.test';
const products={classic:{id:'classic',name:'Classic',collection:'PandaUni',price_cents:2400,availability:'in_stock',visible:1},holiday:{id:'holiday',name:'Holiday',collection:'Holiday',price_cents:1900,availability:'in_stock',visible:1},hidden:{id:'hidden',price_cents:2400,availability:'in_stock',visible:0},sold:{id:'sold',price_cents:2400,availability:'out_of_stock',visible:1}};
const env={RN_SHOP_CATALOG_DB:{prepare(sql){if(sql.includes('rn_shop_collections'))return {all:async()=>({results:['Holiday','Varsity','Future','Custom','PandaUni'].map(collection=>({collection,mode:'open',starts_on:null,ends_on:null}))})};return {bind(id){return {first:async()=>products[id]??null}}}}}};
const item={id:'classic',size:'M',color:'Black',qty:2};
function quote(items,options={}){return onRequestPost({env:options.env??env,request:new Request(origin+'/api/shop-quote',{method:'POST',headers:{origin:options.origin??origin,'content-type':'application/json'},body:JSON.stringify({items})})});}
test('quotes mixed collections from authoritative prices, ignoring supplied price',async()=>{const r=await quote([{...item,price_cents:1},{id:'holiday',size:'L',color:'Cream',qty:1}]);assert.equal(r.status,200);const b=await r.json();assert.equal(b.subtotal_cents,6700);assert.equal(b.items[0].unit_cents,2400);assert.equal(b.payment_enabled,false);});
test('rejects hidden, sold out and unknown products',async()=>{for(const id of ['hidden','sold','missing'])assert.equal((await quote([{...item,id}])).status,409);});
test('rejects incompatible colors',async()=>{assert.equal((await quote([{...item,color:'Cream'}])).status,409);});
test('rejects malformed items and excess total units',async()=>{for(const items of [[],[{...item,qty:0}],[{...item,size:'XS'}],[{...item,qty:12},item]])assert.equal((await quote(items)).status,400);});
test('rejects foreign origins and fails closed without database',async()=>{assert.equal((await quote([item],{origin:'https://other.test'})).status,403);assert.equal((await quote([item],{env:{}})).status,503);});
