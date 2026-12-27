import {readCollections} from "../lib/shop-collections.js";
// Read-only merchandise quote. No payment or order side effects.
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const sizes=new Set(["S","M","L","XL","2XL"]);
export async function onRequestPost({request,env}){
 if(request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Invalid origin"},403);
 if(!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"JSON required"},415);
 let data;try{const raw=await request.text();if(raw.length>4096)return json({error:"Cart too large"},413);data=JSON.parse(raw);}catch{return json({error:"Invalid cart"},400);}
 const items=data?.items;
 if(!Array.isArray(items)||items.length<1||items.length>12)return json({error:"Invalid cart"},400);
 let units=0;
 for(const x of items){if(!x||typeof x.id!=="string"||!/^[a-z0-9-]{1,80}$/.test(x.id)||!sizes.has(x.size)||!["White","Cream","Heather gray","Black"].includes(x.color)||!Number.isSafeInteger(x.qty)||x.qty<1||x.qty>12)return json({error:"Invalid item"},400);units+=x.qty;}
 if(units>12)return json({error:"Maximum 12 shirts"},400);
 if(!env.RN_SHOP_CATALOG_DB)return json({error:"Catalog unavailable"},503);
 try{
 const collections=await readCollections(env.RN_SHOP_CATALOG_DB);
 const open=new Set(collections.filter(c=>c.open).map(c=>c.collection));
 const rows=[];let subtotal=0;
 for(const x of items){
 const p=await env.RN_SHOP_CATALOG_DB.prepare("SELECT id,name,collection,price_cents,availability,visible FROM rn_shop_products WHERE id = ?").bind(x.id).first();
 if(!p||!open.has(p.collection)||p.visible!==1||p.availability!=="in_stock"||!Number.isSafeInteger(p.price_cents)||p.price_cents<1||p.price_cents>100000)return json({error:"Product unavailable",id:x.id},409);
 const colors=p.collection==="PandaUni"?["White","Black"]:["White","Cream","Heather gray"];
 if(!colors.includes(x.color))return json({error:"Color unavailable",id:x.id},409);
 const line=p.price_cents*x.qty;subtotal+=line;rows.push({id:p.id,name:p.name,size:x.size,color:x.color,qty:x.qty,unit_cents:p.price_cents,line_cents:line});
 }
 return json({items:rows,subtotal_cents:subtotal,currency:"usd",payment_enabled:false});
 }catch{return json({error:"Catalog unavailable"},503);}
}
