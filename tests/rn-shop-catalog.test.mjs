import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet,onRequestPost} from '../functions/api/shop-catalog.js';
const policies=['Holiday','Varsity','Future','Custom','PandaUni'].map(collection=>({collection,mode:'open',starts_on:null,ends_on:null}));
const row={id:'ginger-snap',name:'Ginger Snap',collection:'Holiday',mockup_path:'/print-designs/ginger-snap/product-mockup.webp',price_cents:2400,availability:'in_stock'};
test('missing database fails closed',async()=>{const r=await onRequestGet({env:{}});assert.equal(r.status,503);assert.deepEqual(await r.json(),{available:false,products:[]});});
test('database error fails closed',async()=>{const r=await onRequestGet({env:{RN_SHOP_CATALOG_DB:{prepare(){throw Error('unavailable')}}}});assert.equal(r.status,503);});
test('published query and validation',async()=>{const db={prepare(sql){if(sql.includes('rn_shop_collections'))return {all:async()=>({results:policies})};assert.match(sql,/WHERE visible = 1/);return {all:async()=>({results:[row,{...row,id:'bad/path'},{...row,price_cents:-1},{...row,mockup_path:'https://example.com/a'},{...row,availability:'invalid'}]})}}};const r=await onRequestGet({env:{RN_SHOP_CATALOG_DB:db}});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(await r.json(),{available:true,products:[row],collections:policies.map(({collection})=>({collection,open:true}))});});
test('public writes rejected',()=>assert.equal(onRequestPost().status,405));
