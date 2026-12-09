// Isolated draft-order acceptance. No payment, customer PII or fulfillment side effects.
import {onRequestPost as quote} from "./shop-quote.js";
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
export async function onRequestGet({env}){
 // Fixed readiness codes only: no environment values, database rows or raw errors.
 const disabled=(status)=>json({enabled:false,status});
 if(env.RN_SHOP_DRAFT_ORDERS_ENABLED!=="true")return disabled("flag_disabled");
 if(!env.RN_SHOP_CATALOG_DB)return disabled("binding_missing");
 try{
 const db=env.RN_SHOP_CATALOG_DB;
 await db.prepare("SELECT 1").first();
 }catch{return disabled("database_unreachable");}
 try{
 const table=await env.RN_SHOP_CATALOG_DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='rn_shop_orders'").first();
 if(!table)return disabled("order_table_missing");
 await env.RN_SHOP_CATALOG_DB.prepare("SELECT order_reference,cart_json,subtotal_cents,currency,fulfillment,status,created_at,updated_at FROM rn_shop_orders LIMIT 1").first();
 return json({enabled:true,payment_enabled:false});
 }catch{return disabled("order_schema_unavailable");}
}
export async function onRequestPost({request,env}){
 if(env.RN_SHOP_DRAFT_ORDERS_ENABLED!=="true"||!env.RN_SHOP_CATALOG_DB)return json({error:"Draft orders unavailable"},503);
 const origin=new URL(request.url).origin;
 if(request.headers.get("origin")!==origin)return json({error:"Invalid origin"},403);
 if(!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"JSON required"},415);
 let data;try{const raw=await request.text();if(raw.length>4096)return json({error:"Cart too large"},413);data=JSON.parse(raw);}catch{return json({error:"Invalid order"},400);}
 if(!["pickup","shipping"].includes(data?.fulfillment))return json({error:"Invalid fulfillment"},400);
 const key=data?.request_id;
 if(typeof key!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key))return json({error:"Invalid request identifier"},400);
 if(!Array.isArray(data.items)||data.items.length<1||data.items.length>12)return json({error:"Invalid cart"},400);
 const selection=items=>JSON.stringify(items.map(x=>[x?.id,x?.size,x?.color,x?.qty]));
 const reference="RN-SHOP-"+key.replaceAll("-","").toUpperCase();
 const db=env.RN_SHOP_CATALOG_DB;
 const lookup=()=>db.prepare("SELECT order_reference,cart_json,subtotal_cents,currency,fulfillment,status FROM rn_shop_orders WHERE order_reference = ?").bind(reference).first();
 const response=(row,status)=>json({order_reference:row.order_reference,status:row.status,fulfillment:row.fulfillment,subtotal_cents:row.subtotal_cents,currency:row.currency,payment_enabled:false},status);
 const replay=row=>row.status==="draft"&&row.fulfillment===data.fulfillment&&selection(JSON.parse(row.cart_json))===selection(data.items)?response(row,200):json({error:"Request identifier conflict"},409);
 try{
 const existing=await lookup();
 if(existing)return replay(existing);
 }catch{return json({error:"Unable to check draft"},503);}
 // Revalidate new drafts at creation, not against a cached browser quote.
 const result=await quote({env,request:new Request(origin+"/api/shop-quote",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({items:data.items})})});
 if(!result.ok)return result;
 const q=await result.json();

 try{
 const saved=await env.RN_SHOP_CATALOG_DB.prepare("INSERT INTO rn_shop_orders (order_reference,cart_json,subtotal_cents,currency,fulfillment) VALUES (?,?,?,?,?) ON CONFLICT(order_reference) DO NOTHING").bind(reference,JSON.stringify(q.items),q.subtotal_cents,"usd",data.fulfillment).run();
 if(saved.meta?.changes!==1){const existing=await lookup();return existing?replay(existing):json({error:"Unable to save draft"},503);}
 return json({order_reference:reference,status:"draft",fulfillment:data.fulfillment,subtotal_cents:q.subtotal_cents,currency:"usd",payment_enabled:false},201);
 }catch{return json({error:"Unable to save draft"},503);}
}
