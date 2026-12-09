// Protected read-only merchandise draft retrieval. No public order enumeration.
import {authorized} from "./shop-admin-catalog.js";
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
export async function onRequestGet({request,env}){
 if(!await authorized(request,env))return json({error:"Unauthorized"},401);
 if(env.RN_SHOP_ADMIN_ENABLED!=="true"||!env.RN_SHOP_CATALOG_DB)return json({error:"Unavailable"},503);
 const ref=new URL(request.url).searchParams.get("reference");
 if(ref!==null&&!/^RN-SHOP-[A-F0-9]{32}$/.test(ref))return json({error:"Invalid reference"},400);
 try{
 const db=env.RN_SHOP_CATALOG_DB;
 const fields="order_reference,cart_json,subtotal_cents,currency,fulfillment,status,created_at,updated_at";
 if(ref){const row=await db.prepare("SELECT "+fields+" FROM rn_shop_orders WHERE order_reference = ?").bind(ref).first();return row?json({order:row}):json({error:"Not found"},404);}
 const {results}=await db.prepare("SELECT "+fields+" FROM rn_shop_orders ORDER BY created_at DESC,order_reference DESC LIMIT 50").all();
 return json({orders:results});
 }catch{return json({error:"Unavailable"},503);}
}
