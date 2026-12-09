// Separate test-only webhook; no emails, live payments, or fulfillment.
import {enabled,json,lookup,REF} from "./shop-test-checkout.js";
async function verified(raw,header,secret,now){
 const values=String(header||"").split(",").map(x=>x.trim());
 const ts=values.find(x=>x.startsWith("t="))?.slice(2);
 if(!/^\d{10}$/.test(ts||"")||Math.abs(now-Number(ts))>300)return false;
 const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const digest=await crypto.subtle.sign("HMAC",key,enc.encode(ts+"."+raw));
 const expected=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
 return values.filter(x=>x.startsWith("v1=")).map(x=>x.slice(3)).some(s=>/^[a-f0-9]{64}$/.test(s)&&[...s].reduce((m,c,i)=>m|(c.charCodeAt(0)^expected.charCodeAt(i)),0)===0);
}
export async function reconcileTestEvent({request,env},now=Math.floor(Date.now()/1000)){
 if(!enabled(request,env))return json({error:"Test webhook disabled"},503);
 const raw=await request.text();
 if(raw.length>65536)return json({error:"Payload too large"},413);
 if(!await verified(raw,request.headers.get("stripe-signature"),env.RN_SHOP_TEST_WEBHOOK_SECRET,now))return json({error:"Invalid signature"},400);
 let event;try{event=JSON.parse(raw);}catch{return json({error:"Invalid event"},400);}
 if(!["checkout.session.completed","checkout.session.expired"].includes(event?.type))return json({received:true,ignored:true});
 const s=event?.data?.object,m=s?.metadata;
 if(m?.order_type!=="universal_merchandise_test")return json({received:true,ignored:true});
 const ref=m.order_reference;
 if(event.object!=="event"||event.livemode!==false||s?.livemode!==false||s.object!=="checkout.session"||s.mode!=="payment"||m.source!=="reasonablenoise"||!REF.test(String(ref||""))||s.client_reference_id!==ref||!/^cs_test_[A-Za-z0-9]+$/.test(String(s.id||""))||!/^evt_[A-Za-z0-9]+$/.test(String(event.id||"")))return json({error:"Invalid test event"},400);
 const db=env.RN_SHOP_CATALOG_DB;
 try{
  const row=await lookup(db,ref);
  if(!row||row.origin!==new URL(request.url).origin||row.session_id!==s.id||m.fulfillment!==row.fulfillment)return json({error:"Test session mismatch"},503);
  const paid=event.type==="checkout.session.completed";
  if(paid&&s.payment_status!=="paid")return json({received:true,pending:true});
  if(paid&&(s.currency!=="usd"||s.amount_subtotal!==row.subtotal_cents||s.amount_total!==row.total_cents||s.total_details?.amount_shipping!==row.shipping_cents||s.total_details?.amount_tax!==row.tax_cents||s.total_details?.amount_discount!==0))return json({error:"Test payment amount mismatch"},400);
  if(!paid&&(s.status!=="expired"||s.payment_status==="paid"))return json({error:"Invalid expiration"},400);
  if(row.status==="paid"&&paid||row.status==="expired"&&!paid)return json({received:true,duplicate:true});
  if(row.status!=="pending")return json({error:"Conflicting terminal state"},409);
  const next=paid?"paid":"expired";
  const result=await db.prepare("UPDATE rn_shop_test_checkouts SET status=?,event_id=?,paid_at=CASE WHEN ?='paid' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE order_reference=? AND session_id=? AND status='pending'").bind(next,event.id,next,ref,s.id).run();
  if(result.meta?.changes===1)return json({received:true,test_only:true});
  const current=await lookup(db,ref);
  return current?.status===next?json({received:true,duplicate:true}):json({error:"Test transition unavailable"},503);
 }catch{return json({error:"Test reconciliation unavailable"},503);}
}
export const onRequestPost=ctx=>reconcileTestEvent(ctx);
