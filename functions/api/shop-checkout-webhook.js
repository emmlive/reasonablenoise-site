// Dedicated sandbox webhook. No legacy routing, fulfillment, or outbound email.
import {json,sandbox,stripe,lookup,referencePattern,sessionPattern} from "./shop-checkout.js";
async function verified(raw,header,secret){
 const parts=String(header||"").split(",").map(x=>x.trim());
 const times=parts.filter(x=>x.startsWith("t="));
 const t=times[0]?.slice(2);
 if(times.length!==1||!/^\d{10}$/.test(t||"")||Math.abs(Date.now()/1000-Number(t))>300)return false;
 const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const digest=await crypto.subtle.sign("HMAC",key,enc.encode(t+"."+raw));
 const expected=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
 return parts.filter(x=>x.startsWith("v1=")).some(x=>{const sig=x.slice(3);return /^[a-f0-9]{64}$/.test(sig)&&Array.from(sig,(c,i)=>c.charCodeAt(0)^expected.charCodeAt(i)).reduce((a,b)=>a|b,0)===0;});
}
const types=new Set(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired"]);
function matches(s,order){
 return s?.object==="checkout.session"&&s.livemode===false&&s.mode==="payment"&&s.currency==="usd"&&s.client_reference_id===order.reference&&s.metadata?.source==="reasonablenoise"&&s.metadata?.order_type==="universal_merchandise_test"&&s.metadata?.order_reference===order.reference&&s.metadata?.fulfillment===order.fulfillment&&sessionPattern.test(s.id||"")&&(!order.session_id||order.session_id===s.id);
}
export async function onRequestPost({request,env}){
 // Continue reconciling already-started sessions even after disabling new checkouts.
 if(!sandbox({...env,RN_SHOP_TEST_CHECKOUT_ENABLED:"true"})||new URL(request.url).origin!==env.RN_SHOP_TEST_ORIGIN)return json({error:"Webhook unavailable"},503);
 const raw=await request.text();if(raw.length>65536)return json({error:"Payload too large"},413);
 if(!await verified(raw,request.headers.get("stripe-signature"),env.RN_SHOP_TEST_WEBHOOK_SECRET))return json({error:"Invalid signature"},400);
 let e;try{e=JSON.parse(raw);}catch{return json({error:"Invalid event"},400);}
 if(e?.object!=="event"||e.livemode!==false||!/^evt_[A-Za-z0-9]+$/.test(e.id||""))return json({error:"Invalid event"},400);
 const snapshot=e.data?.object;
 if(!types.has(e.type)||snapshot?.metadata?.order_type!=="universal_merchandise_test")return json({received:true,ignored:true});
 const reference=snapshot.metadata.order_reference;
 if(!referencePattern.test(reference||"")||!sessionPattern.test(snapshot.id||""))return json({error:"Invalid reference"},400);
 try{
 const order=await lookup(env,reference);
 if(!order||!matches(snapshot,order))return json({error:"Order not reconciled"},503);
 // Fresh source of truth: never apply stale amounts or state from the event.
 const s=await stripe(env,"checkout/sessions/"+snapshot.id);
 if(s.id!==snapshot.id||!matches(s,order))return json({error:"Session mismatch"},503);
 const db=env.RN_SHOP_CATALOG_DB;
 if(s.payment_status==="paid"){
 const tax=s.total_details?.amount_tax,shipping=s.total_details?.amount_shipping;
 const discount=s.total_details?.amount_discount;
 if(s.status!=="complete"||s.amount_subtotal!==order.subtotal_cents||shipping!==order.shipping_cents||discount!==0||!Number.isSafeInteger(tax)||tax<0||s.amount_total!==order.subtotal_cents+order.shipping_cents+tax||!Number.isSafeInteger(s.amount_total)|| (order.fulfillment==="shipping"&&s.automatic_tax?.status!=="complete"))return json({error:"Payment amount mismatch"},503);
 const email=s.customer_details?.email,shippingDetails=s.collected_information?.shipping_details||s.shipping_details;
 if(typeof email!=="string"||email.length>254||!email.includes("@")||(order.fulfillment==="shipping"&&shippingDetails?.address?.country!=="US"))return json({error:"Customer details unavailable"},503);
 const customer=JSON.stringify({email,name:s.customer_details?.name||null,shipping:order.fulfillment==="shipping"?shippingDetails:null});
 // A single atomic, monotonic transition stores the event, verified money and details.
 const result=await db.prepare("UPDATE rn_shop_payments SET status='paid',session_id=?,total_cents=?,tax_cents=?,customer_json=?,paid_at=CURRENT_TIMESTAMP,event_id=? WHERE reference=? AND status!='paid' AND (session_id IS NULL OR session_id=?)").bind(s.id,s.amount_total,tax,customer,e.id,reference,s.id).run();
 if(result.meta?.changes!==1){const current=await lookup(env,reference);if(current?.status!=="paid"||current.session_id!==s.id||current.total_cents!==s.amount_total)return json({error:"Payment transition unavailable"},503);}
 return json({received:true,paid:true,duplicate:result.meta?.changes!==1});
 }
 const status=s.status==="expired"?"expired":e.type==="checkout.session.async_payment_failed"&&s.status==="complete"&&s.payment_status==="unpaid"?"failed":null;
 if(status)await db.prepare("UPDATE rn_shop_payments SET status=?,session_id=?,event_id=? WHERE reference=? AND status='pending' AND (session_id IS NULL OR session_id=?)").bind(status,s.id,e.id,reference,s.id).run();
 return json({received:true,pending:!status});
 }catch{return json({error:"Webhook temporarily unavailable"},503);}
}
