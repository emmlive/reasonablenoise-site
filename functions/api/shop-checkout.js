// Universal merchandise. Sandbox only: separate credentials, ledger and origin.
import {onRequestPost as quote} from "./shop-quote.js";
export const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
export const referencePattern=/^RN-PAY-[A-F0-9]{32}$/;
export const sessionPattern=/^cs_test_[A-Za-z0-9]+$/;
export function sandbox(env){
 try{
 const u=new URL(env.RN_SHOP_TEST_ORIGIN);
 return env.RN_SHOP_TEST_CHECKOUT_ENABLED==="true" &&
 /^(?:sk|rk)_test_[A-Za-z0-9]+$/.test(env.RN_SHOP_TEST_STRIPE_KEY||"") &&
 /^whsec_[A-Za-z0-9]+$/.test(env.RN_SHOP_TEST_WEBHOOK_SECRET||"") &&
 /^txr_[A-Za-z0-9]+$/.test(env.RN_SHOP_TEST_PICKUP_TAX_RATE||"") &&
 env.RN_SHOP_TEST_TAX_APPROVED==="true" && /^txcd_[0-9]+$/.test(env.RN_SHOP_TEST_PRODUCT_TAX_CODE||"") &&
 u.protocol==="https:" && u.origin===env.RN_SHOP_TEST_ORIGIN &&
 !["reasonablenoise.com","www.reasonablenoise.com","reasonablenoise-site.pages.dev"].includes(u.hostname) &&
 !!env.RN_SHOP_CATALOG_DB;
 }catch{return false;}
}
export async function stripe(env,path,params,reference){
 const headers={authorization:"Bearer "+env.RN_SHOP_TEST_STRIPE_KEY,"stripe-version":"2026-12-16.endive"};
 if(params!==undefined){headers["content-type"]="application/x-www-form-urlencoded";headers["idempotency-key"]=reference;}
 const r=await fetch("https://api.stripe.com/v1/"+path,{method:params===undefined?"GET":"POST",headers,body:params});
 if(!r.ok)throw Error("Stripe unavailable");return r.json();
}
export const lookup=(env,reference)=>env.RN_SHOP_CATALOG_DB.prepare("SELECT * FROM rn_shop_payments WHERE reference=?").bind(reference).first();
const checkoutUrl=value=>{try{const u=new URL(value);return u.protocol==="https:"&&u.hostname==="checkout.stripe.com"&&!u.username&&!u.password;}catch{return false;}};
const selection=items=>JSON.stringify(items.map(x=>[x?.id,x?.size,x?.color,x?.qty]));
export async function onRequestGet({env,request}){
 // Temporary isolated-preview diagnosis. Never expose configuration or record data in a response or log.
 if(new URL(request.url).origin==="https://feature-rn-stripe-sandbox-re.reasonablenoise-catalog-isolated.pages.dev"){
 const checks={flag:env.RN_SHOP_TEST_CHECKOUT_ENABLED==="true",stripeKey:/^(?:sk|rk)_test_[A-Za-z0-9]+$/.test(env.RN_SHOP_TEST_STRIPE_KEY||""),webhookSecret:/^whsec_[A-Za-z0-9]+$/.test(env.RN_SHOP_TEST_WEBHOOK_SECRET||""),pickupTax:/^txr_[A-Za-z0-9]+$/.test(env.RN_SHOP_TEST_PICKUP_TAX_RATE||""),productTax:/^txcd_[0-9]+$/.test(env.RN_SHOP_TEST_PRODUCT_TAX_CODE||""),taxApproved:env.RN_SHOP_TEST_TAX_APPROVED==="true",origin:env.RN_SHOP_TEST_ORIGIN===new URL(request.url).origin,catalog:!!env.RN_SHOP_CATALOG_DB,ledger:false};
 try{await env.RN_SHOP_CATALOG_DB.prepare("SELECT reference,stripe_params,session_id,status FROM rn_shop_payments LIMIT 1").first();checks.ledger=true;}catch{}
 console.info("RN_SHOP_TEST_READINESS",JSON.stringify(checks));
 }
 if(!sandbox(env)||new URL(request.url).origin!==env.RN_SHOP_TEST_ORIGIN)return json({enabled:false});
 try{await env.RN_SHOP_CATALOG_DB.prepare("SELECT reference,stripe_params,session_id,status FROM rn_shop_payments LIMIT 1").first();return json({enabled:true,test_mode:true,shipping_cents:999});}
 catch{return json({enabled:false});}
}
export async function onRequestPost({env,request}){
 if(!sandbox(env)||new URL(request.url).origin!==env.RN_SHOP_TEST_ORIGIN)return json({error:"Checkout unavailable"},503);
 const origin=env.RN_SHOP_TEST_ORIGIN;
 if(request.headers.get("origin")!==origin)return json({error:"Invalid origin"},403);
 if(!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"JSON required"},415);
 let b;try{const raw=await request.text();if(raw.length>4096)return json({error:"Cart too large"},413);b=JSON.parse(raw);}catch{return json({error:"Invalid cart"},400);}
 if(typeof b?.request_id!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(b?.request_id||"")||!["pickup","shipping"].includes(b?.fulfillment)||!Array.isArray(b?.items)||b.items.length<1||b.items.length>12)return json({error:"Invalid checkout"},400);
 const reference="RN-PAY-"+b.request_id.replaceAll("-","").toUpperCase();
 const selected=selection(b.items),db=env.RN_SHOP_CATALOG_DB;
 try{
 let order=await lookup(env,reference);
 if(!order){
 const result=await quote({env,request:new Request(origin+"/api/shop-quote",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({items:b.items})})});
 if(!result.ok)return result;
 const q=await result.json();
 const shipping=b.fulfillment==="shipping",expires=Math.floor(Date.now()/1000)+3600;
 const p=new URLSearchParams({mode:"payment",ui_mode:"hosted_page",integration_identifier:"rn_merch_sandbox_kqfmpzva","adaptive_pricing[enabled]":"false",client_reference_id:reference,success_url:origin+"/shop/?checkout=returned",cancel_url:origin+"/shop/?checkout=cancelled",expires_at:String(expires),"metadata[source]":"reasonablenoise","metadata[order_type]":"universal_merchandise_test","metadata[order_reference]":reference,"metadata[fulfillment]":b.fulfillment,"billing_address_collection":"required"});
 if(shipping){
 p.set("automatic_tax[enabled]","true");p.set("shipping_address_collection[allowed_countries][0]","US");
 p.set("shipping_options[0][shipping_rate_data][type]","fixed_amount");
 p.set("shipping_options[0][shipping_rate_data][display_name]","Standard US shipping");
 p.set("shipping_options[0][shipping_rate_data][tax_behavior]","exclusive");
 p.set("shipping_options[0][shipping_rate_data][fixed_amount][amount]","999");
 p.set("shipping_options[0][shipping_rate_data][fixed_amount][currency]","usd");
 }
 q.items.forEach((x,i)=>{const k="line_items["+i+"]";p.set(k+"[quantity]",String(x.qty));p.set(k+"[price_data][currency]","usd");p.set(k+"[price_data][unit_amount]",String(x.unit_cents));p.set(k+"[price_data][tax_behavior]","exclusive");p.set(k+"[price_data][product_data][name]",x.name+" — "+x.size+" / "+x.color);p.set(k+"[price_data][product_data][tax_code]",env.RN_SHOP_TEST_PRODUCT_TAX_CODE);if(!shipping)p.set(k+"[tax_rates][0]",env.RN_SHOP_TEST_PICKUP_TAX_RATE);});
 await db.prepare("INSERT INTO rn_shop_payments(reference,selection_json,cart_json,subtotal_cents,shipping_cents,fulfillment,stripe_params,expires_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(reference) DO NOTHING").bind(reference,selected,JSON.stringify(q.items),q.subtotal_cents,shipping?999:0,b.fulfillment,p.toString(),expires).run();
 order=await lookup(env,reference);
 }
 if(!order||order.selection_json!==selected||order.fulfillment!==b.fulfillment)return json({error:"Checkout request conflict"},409);
 if(order.status!=="pending")return json({reference,status:order.status},200);
 if(order.expires_at<=Math.floor(Date.now()/1000)+60)return json({error:"Checkout expired",reference},409);
 // Do not issue or re-expose a pending checkout link after a product or collection is closed.
 // Previously issued Stripe sessions may still reconcile via the signed webhook.
 const currentQuote=await quote({env,request:new Request(origin+"/api/shop-quote",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({items:b.items})})});
 if(!currentQuote.ok)return currentQuote;
 const current=await currentQuote.json();
 if(current.subtotal_cents!==order.subtotal_cents||JSON.stringify(current.items)!==order.cart_json)return json({error:"Checkout selection changed; review your bag",reference},409);
 if(order.session_id&&checkoutUrl(order.checkout_url))return json({reference,status:"pending",url:order.checkout_url,test_mode:true});
 const s=await stripe(env,"checkout/sessions",order.stripe_params,reference);
 if(!sessionPattern.test(s.id||"")||s.livemode!==false||s.client_reference_id!==reference||!checkoutUrl(s.url))return json({error:"Session verification failed"},502);
 await db.prepare("UPDATE rn_shop_payments SET session_id=?,checkout_url=? WHERE reference=? AND (session_id IS NULL OR session_id=?)").bind(s.id,s.url,reference,s.id).run();
 order=await lookup(env,reference);
 if(order?.session_id!==s.id||!checkoutUrl(order.checkout_url))return json({error:"Checkout not saved"},503);
 return order.status==="pending"?json({reference,status:"pending",url:order.checkout_url,test_mode:true}):json({reference,status:order.status});
 }catch{return json({error:"Checkout unavailable; retry the same selection"},503);}
}
