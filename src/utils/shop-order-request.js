// Browser-only handoff: no customer information, payment or automatic submission.
export const REQUEST_KEY="rn-shop-request-v1";
export function requestMessage(quote,fulfillment){
 if(!["pickup","shipping"].includes(fulfillment)||!Array.isArray(quote?.items)||quote.items.length<1||quote.items.length>12||quote.currency!=="usd"||quote.payment_enabled!==false)throw Error("Invalid quote");
 let count=0,total=0;
 const money=c=>"$"+(c/100).toFixed(2);
 const rows=quote.items.map(x=>{
  if(!/^[a-z0-9-]{1,80}$/.test(x.id)||typeof x.name!=="string"||!x.name.trim()||!["S","M","L","XL","2XL"].includes(x.size)||!["White","Cream","Heather gray","Black"].includes(x.color)||!Number.isSafeInteger(x.qty)||x.qty<1||x.qty>12||!Number.isSafeInteger(x.unit_cents)||x.unit_cents<1||x.unit_cents>100000||x.line_cents!==x.qty*x.unit_cents)throw Error("Invalid item");
  count+=x.qty;total+=x.line_cents;
  return x.id+" / "+x.size+" / "+x.color+" x"+x.qty+" @ "+money(x.unit_cents);
 });
 if(count>12||total!==quote.subtotal_cents)throw Error("Invalid subtotal");
 const result=["Merchandise order inquiry (not a confirmed order).",...rows,"Estimated merchandise subtotal: "+money(total),"Preference: "+(fulfillment==="pickup"?"Local pickup":"Shipping"),"Please confirm availability, final price, tax and delivery. No payment collected."].join("\n");
 if(result.length>1000)throw Error("Request too long; contact us with smaller selections.");
 return result;
}
export function readRequest(storage){
 try{const value=JSON.parse(storage.getItem(REQUEST_KEY)||"null");if(typeof value?.message!=="string"||value.message.length>1000||!value.message.startsWith("Merchandise order inquiry (not a confirmed order).\n"))return null;return value.message;}catch{return null;}
}
