import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {requestMessage,readRequest,REQUEST_KEY} from '../src/utils/shop-order-request.js';
const ids=['ginger-snap','spirit-wildcats','ambition-rocket','pandauni-classic','custom-example'];
const items=ids.map(id=>({id,name:id,size:'M',color:id==='pandauni-classic'?'Black':'White',qty:1,unit_cents:2400,line_cents:2400}));
const quote={items,subtotal_cents:12000,currency:'usd',payment_enabled:false};
test('mixed collection inquiry includes every selection, correct estimate and fulfillment',()=>{
 for(const f of ['pickup','shipping']){
 const message=requestMessage(quote,f);for(const id of ids)assert.ok(message.includes(id));assert.match(message,/\$120\.00/);assert.match(message,/No payment collected/);assert.ok(message.includes(f==='pickup'?'Local pickup':'Shipping'));assert.ok(message.length<=1000);}
});
test('invalid or inconsistent quote fails closed',()=>{
 for(const q of [{...quote,items:[]},{...quote,subtotal_cents:1},{...quote,payment_enabled:true},{...quote,items:[{...items[0],qty:13}]}])assert.throws(()=>requestMessage(q,'pickup'));
 assert.throws(()=>requestMessage(quote,'unknown'));
});
test('oversize inquiry is rejected rather than truncated by existing contact endpoint',()=>{
 const rows=Array.from({length:12},(_,i)=>({...items[0],id:'x'.repeat(77)+i,qty:1}));
 assert.throws(()=>requestMessage({...quote,items:rows,subtotal_cents:28800},'pickup'),/too long/);
});
test('session handoff contains only inquiry message and safely handles invalid storage',()=>{
 const message=requestMessage(quote,'shipping');
 assert.equal(readRequest({getItem(k){assert.equal(k,REQUEST_KEY);return JSON.stringify({message});}}),message);
 assert.equal(readRequest({getItem(){return 'invalid';}}),null);
 assert.equal(readRequest({getItem(){return JSON.stringify({message:'wrong'});}}),null);
});
test('storefront revalidates before handoff; contact requires manual submit; existing DTF path stays intact',()=>{
 const shop=readFileSync(new URL('../src/pages/shop.astro',import.meta.url),'utf8');
 const contact=readFileSync(new URL('../src/pages/contact.astro',import.meta.url),'utf8');
 assert.match(shop,/id="request-order" disabled/);assert.match(shop,/snapshot!==draftKey\(\)/);assert.match(shop,/requestMessage\(quote,selection.fulfillment\)/);assert.match(shop,/sessionStorage.setItem\(REQUEST_KEY/);
 assert.match(contact,/Merchandise order inquiry/);assert.match(contact,/readRequest\(sessionStorage\)/);assert.match(contact,/event.preventDefault\(\)/);assert.match(contact,/fetch\("\/api\/contact", requestOptions\)/);assert.match(contact,/if \(isDtf\)/);assert.match(contact,/formData.set\("message", payload.message\)/);
});
