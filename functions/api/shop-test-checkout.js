// Strictly test-mode checkout on the isolated Pages project. No live payment path.
import {onRequestPost as quote} from "./shop-quote.js";
export const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const REF=/^RN-SHOPTEST-[A-F0-9]{32}$/;
const SESSION=/^cs_test_[A-Za-z0-9]+$/;
const FEE=999; // Explicit test fixture, not an approved commercial shipping rate.
export function enabled(request,env){
 const origin=new URL(request.url).origin;
 return /^https:\/\/[a-z0-9-]+\.reasonablenoise-catalog-isolated\.pages\.dev$/.test(origin)
  && env.RN_SHOP_TEST_ORIGIN===origin
  && env.RN_SHOP_TEST_CHECKOUT_ENABLED==="true"
  && /^sk_test_[A-Za-z0-9]+$/.test(String(env.RN_SHOP_STRIPE_TEST_SECRET_KEY||""))
  && /^whsec_[A-Za-z0-9]+$/.test(String(env.RN_SHOP_TEST_WEBHOOK_SECRET||""))
  && Boolean(env.RN_SHOP_CATALOG_DB);
}
export const lookup=(db,ref)=>db.prepare("SELECT * FROM rn_shop_test_checkouts WHERE order_reference=?").bind(ref).first();
const selection=items=>JSON.stringify(items.map(x=>[x?.id,x?.size,x?.color,x?.qty]));
function safeUrl(value){
 try{const u=new URL(value);return u.origin==="https://checkout.stripe.com"&&!u.username&&!u.password;}catch{return false;}
}
function reply(row,now){
 const base={reference:row.order_reference,test_only:true,status:row.status,subtotal_cents:row.subtotal_cents,shipping_cents:row.shipping_cents,tax_cents:row.tax_cents,total_cents:row.total_cents};
 if(row.status==="paid")return json(base);
 if(row.status!=="pending"||now>=row.expires_unix)return json({...base,error:"Test session expired"},409);
 if(!SESSION.test(String(row.session_id||""))||!safeUrl(row.session_url))return json({error:"Test session unavailable"},503);
 return json({...base,url:row.session_url});
}
async function ready(db){
 try{await db.prepare("SELECT order_reference,origin,cart_json,total_cents,status,session_id,event_id FROM rn_shop_test_checkouts LIMIT 1").first();return true;}catch{return false;}
}
export async function onRequestGet({request,env}){
 if(!enabled(request,env))return json({enabled:false,test_only:true});
 return json({enabled:await ready(env.RN_SHOP_CATALOG_DB),test_only:true,shipping_fixture_cents:FEE,tax_fixture_cents:0});
}
export async function createTestCheckout({request,env},provider=fetch,now=Math.floor(Date.now()/1000)){
 if(!enabled(request,env))return json({error:"Test checkout disabled"},503);
 const origin=new URL(request.url).origin;
 if(request.headers.get("origin")!==origin)return json({error:"Invalid origin"},403);
 if(!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"JSON required"},415);
 let data;try{const raw=await request.text();if(raw.length>4096)return json({error:"Cart too large"},413);data=JSON.parse(raw);}catch{return json({error:"Invalid request"},400);}
 if(typeof data?.request_id!=="string"||!UUID.test(data.request_id)||!["pickup","shipping"].includes(data.fulfillment)||!Array.isArray(data.items)||data.items.length<1||data.items.length>12)return json({error:"Invalid checkout selection"},400);
 const ref="RN-SHOPTEST-"+data.request_id.replaceAll("-","").toUpperCase();
 const db=env.RN_SHOP_CATALOG_DB;
 try{
  let row=await lookup(db,ref);
  if(!row){
   const qresponse=await quote({env,request:new Request(origin+"/api/shop-quote",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({items:data.items})})});
   if(!qresponse.ok)return qresponse;
   const q=await qresponse.json(),shipping=data.fulfillment==="shipping"?FEE:0;
   await db.prepare("INSERT INTO rn_shop_test_checkouts(order_reference,origin,cart_json,subtotal_cents,shipping_cents,tax_cents,total_cents,fulfillment,created_unix,expires_unix) VALUES(?,?,?,?,?,0,?,?,?,?) ON CONFLICT(order_reference) DO NOTHING").bind(ref,origin,JSON.stringify(q.items),q.subtotal_cents,shipping,q.subtotal_cents+shipping,data.fulfillment,now,now+3600).run();
   row=await lookup(db,ref);
  }
  if(!row)return json({error:"Test order storage unavailable"},503);
  if(row.origin!==origin||row.fulfillment!==data.fulfillment||selection(JSON.parse(row.cart_json))!==selection(data.items))return json({error:"Checkout identifier conflict"},409);
  if(row.status!=="pending"||row.session_id)return reply(row,now);
  // Never recreate an uncertain session beyond the retry window. Stripe retains
  // idempotency keys longer than this; expiry is fixed in the stored snapshot.
  if(now-row.created_unix>=1200||now>=row.expires_unix)return json({error:"Test attempt expired; start a new selection"},409);
  const params=new URLSearchParams();
  params.set("mode","payment");
  params.set("payment_method_types[0]","card");
  params.set("success_url",origin+"/shop/?test_checkout=returned");
  params.set("cancel_url",origin+"/shop/?test_checkout=cancelled");
  params.set("client_reference_id",ref);
  params.set("expires_at",String(row.expires_unix));
  params.set("customer_email","checkout-test@example.com");
  params.set("billing_address_collection","required");
  params.set("metadata[source]","reasonablenoise");
  params.set("metadata[order_type]","universal_merchandise_test");
  params.set("metadata[order_reference]",ref);
  params.set("metadata[fulfillment]",row.fulfillment);
  params.set("metadata[fulfillment_status]","test_only_do_not_fulfill");
  if(row.fulfillment==="shipping"){
   params.set("shipping_address_collection[allowed_countries][0]","US");
   params.set("shipping_options[0][shipping_rate_data][type]","fixed_amount");
   params.set("shipping_options[0][shipping_rate_data][fixed_amount][amount]",String(row.shipping_cents));
   params.set("shipping_options[0][shipping_rate_data][fixed_amount][currency]","usd");
   params.set("shipping_options[0][shipping_rate_data][display_name]","Test shipping fixture");
  }
  JSON.parse(row.cart_json).forEach((item,i)=>{
   const p="line_items["+i+"]";
   params.set(p+"[quantity]",String(item.qty));
   params.set(p+"[price_data][currency]","usd");
   params.set(p+"[price_data][unit_amount]",String(item.unit_cents));
   params.set(p+"[price_data][product_data][name]","TEST — "+item.name+" — "+item.size+" / "+item.color);
  });
  let result,session;
  try{result=await provider("https://api.stripe.com/v1/checkout/sessions",{method:"POST",headers:{authorization:"Bearer "+env.RN_SHOP_STRIPE_TEST_SECRET_KEY,"content-type":"application/x-www-form-urlencoded","idempotency-key":ref},body:params.toString()});if(!result.ok)return json({error:"Test provider unavailable; retry same selection"},502);session=await result.json();}catch{return json({error:"Test provider unavailable; retry same selection"},502);}
  if(session?.object!=="checkout.session"||session.livemode!==false||session.mode!=="payment"||session.client_reference_id!==ref||!SESSION.test(String(session.id||""))||!safeUrl(session.url))return json({error:"Invalid test provider response"},502);
  await db.prepare("UPDATE rn_shop_test_checkouts SET session_id=?,session_url=? WHERE order_reference=? AND status='pending' AND session_id IS NULL").bind(session.id,session.url,ref).run();
  const stored=await lookup(db,ref);
  if(!stored||stored.session_id!==session.id)return json({error:"Test session reconciliation unavailable"},503);
  return reply(stored,now);
 }catch{return json({error:"Test checkout unavailable"},503);}
}
export const onRequestPost=ctx=>createTestCheckout(ctx);
