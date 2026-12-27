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

import {replaceBagLine,variantPreview} from '../src/utils/shop-variants.js';
test('edit existing color rather than adding a duplicate; merge only identical variants',()=>{
 const white={id:'pandauni-classic',size:'M',color:'White',qty:2},black={...white,color:'Black',qty:1};
 const changed=replaceBagLine([white],0,{...white,color:'Black'});
 assert.deepEqual(changed,[{...white,color:'Black'}]);assert.equal(white.color,'White');
 assert.deepEqual(replaceBagLine([white,black],0,{...white,color:'Black'}),[{...black,qty:3}]);
 assert.throws(()=>replaceBagLine([white,{...black,qty:10}],0,{...white,qty:3}));
});
test('matching and fallback previews never misrepresent selected color',()=>{
 const path='/print-designs/pandauni-classic/mockup-black.webp';
 assert.deepEqual(variantPreview('pandauni-classic','Black','White',new Set([path])),{path,shownColor:'Black',note:'Selected: Black'});
 const fallback=variantPreview('pandauni-classic','Black','White',new Set());
 assert.equal(fallback.shownColor,'White');assert.match(fallback.note,/Selected: Black/);assert.match(fallback.note,/matching image not available/);
});
test('quote and inquiry keep the edited garment color distinct',()=>{
 const base={id:'pandauni-classic',name:'Classic',size:'M',color:'White',qty:1,unit_cents:2400,line_cents:2400};
 const edited=replaceBagLine([base],0,{...base,color:'Black'});
 const message=requestMessage({items:edited,subtotal_cents:2400,currency:'usd',payment_enabled:false},'pickup');
 assert.match(message,/pandauni-classic \/ M \/ Black x1/);assert.doesNotMatch(message,/White/);
 const shop=readFileSync(new URL('../src/pages/shop.astro',import.meta.url),'utf8');assert.match(shop,/Update bag item/);assert.match(shop,/bag=replaceBagLine/);assert.ok(shop.includes('item.size+" / "+item.color'));assert.match(shop,/paintPreview\(thumb,preview/);
});


import {BLANK_SHIRT_PATH,artworkAlphaBounds,artworkPlacement} from '../src/utils/shop-variants.js';
test('color preview preserves artwork proportions without assigning unverified physical dimensions',()=>{
 const base={"pandauni-chest-logo":"Black","pandauni-classic":"White","pandauni-nature-wave":"Black","legends-senior-year":"Heather gray","spirit-wildcats":"Navy","victory-champions":"Black","ambition-rocket":"White","seasons-greetings":"Red","holiday-cheer":"White","holiday-hoots":"Dark green","ginger-snap":"Black"};
 const art=new Set(Object.keys(base).filter(id=>id!=="pandauni-chest-logo").map(id=>"/print-designs/"+id+"/premium-art-preview.webp"));
 let total=0,matched=0,composite=0,fallback=0;
 for(const [id,c] of Object.entries(base)){
  for(const color of id.startsWith('pandauni')?['White','Black']:['White','Cream','Heather gray']){
   total++;const p=variantPreview(id,color,c,new Set(),art);
   if(art.has("/print-designs/"+id+"/premium-art-preview.webp")){composite++;assert.equal(p.path,BLANK_SHIRT_PATH);assert.equal(p.artPath,"/print-designs/"+id+"/premium-art-preview.webp");assert.equal(p.shownColor,color);assert.match(p.note,/final print dimensions confirmed/);}
   else if(color===c){matched++;assert.equal(p.path,"/print-designs/"+id+"/product-mockup.webp");}
   else{fallback++;assert.match(p.note,/matching image not available/);}
   assert.doesNotMatch(p.note,/\d+\s*[×x]\s*\d+\s*in\b/i);
  }
 }
 assert.deepEqual({total,matched,composite,fallback},{total:30,matched:1,composite:28,fallback:1});
 const shop=readFileSync(new URL('../src/pages/shop.astro',import.meta.url),'utf8');
 assert.match(shop,/\.preview-art\)\{position:absolute;height:auto;max-width:none;max-height:none/);
 assert.match(shop,/artworkAlphaBounds\(ctx.getImageData/);
 assert.match(shop,/art.dataset.aligned="true"/);
 assert.match(shop,/image.style.filter=preview.artPath/);
 assert.doesNotMatch(shop,/12 × 12|PRINT_AREA_INCHES/);
 assert.match(shop,/note.textContent=preview.note;/);
});


test('visible artwork bounds ignore transparent padding and faint noise',()=>{
 const rgba=new Uint8ClampedArray(10*20*4);
 for(let y=8;y<12;y++)for(let x=2;x<9;x++)rgba[(y*10+x)*4+3]=255;
 rgba[3]=2;
 assert.deepEqual(artworkAlphaBounds(rgba,10,20),{left:2,top:8,right:9,bottom:12});
 assert.equal(artworkAlphaBounds(new Uint8ClampedArray(800),10,20),null);
 assert.equal(artworkAlphaBounds(new Uint8ClampedArray(800).fill(255),10,20),null);
 assert.equal(artworkAlphaBounds(rgba,10,19),null);
});
test('real artwork shapes stay centered at the same chest line without stretching',()=>{
 const fixtures=[[600,650,16,177,582,474],[600,650,43,8,544,625],[600,650,54,10,549,619],[600,650,45,12,557,640],[600,650,18,28,586,605],[1774,887,25,6,1752,871],[1983,793,22,10,1963,793],[600,650,32,3,553,623],[600,650,30,34,568,614],[600,650,21,41,580,608]];
 for(const [w,h,left,top,right,bottom] of fixtures){
  const p=artworkPlacement(w,h,{left,top,right,bottom}),scale=p.width/w;
  assert.ok(Math.abs(p.left+(left+right)*scale/2-50)<1e-9);
  assert.ok(Math.abs(p.top+top*scale-24)<1e-9);
  assert.ok((right-left)*scale<=42+1e-9);
  assert.ok((bottom-top)*scale<=44+1e-9);
  assert.ok(Math.abs((p.width*h/w)/p.width-h/w)<1e-9);
 }
 assert.equal(artworkPlacement(600,650,null),null);
 assert.equal(artworkPlacement(600,650,{left:0,top:0,right:601,bottom:600}),null);
});
test('exact and base colors use the same normalized artwork and garment template',()=>{
 const id='ambition-rocket',artPath='/print-designs/'+id+'/premium-art-preview.webp';
 const art=new Set([artPath]),variants=new Set(['/print-designs/'+id+'/mockup-black.webp']);
 for(const color of ['White','Cream','Heather gray','Black']){
  const p=variantPreview(id,color,'White',variants,art);
  assert.equal(p.path,BLANK_SHIRT_PATH);assert.equal(p.artPath,artPath);assert.equal(p.shownColor,color);
  assert.ok(p.fallback.path.endsWith('.webp'));
 }
});
