import {authorized} from "./shop-admin-catalog.js";
import {json,referencePattern} from "./shop-checkout.js";
export async function onRequestGet({request,env}){
 if(!await authorized(request,env))return json({error:"Unauthorized"},401);
 if(env.RN_SHOP_ADMIN_ENABLED!=="true"||!env.RN_SHOP_CATALOG_DB)return json({error:"Unavailable"},503);
 const ref=new URL(request.url).searchParams.get("reference");
 if(ref!==null&&!referencePattern.test(ref))return json({error:"Invalid reference"},400);
 const sql="SELECT reference,cart_json,subtotal_cents,shipping_cents,fulfillment,status,total_cents,tax_cents,paid_at,created_at FROM rn_shop_payments";
 try{
 const db=env.RN_SHOP_CATALOG_DB;
 if(ref){const row=await db.prepare(sql+" WHERE reference=?").bind(ref).first();return row?json({order:row,test_mode:true}):json({error:"Not found"},404);}
 const {results}=await db.prepare(sql+" ORDER BY created_at DESC,reference DESC LIMIT 50").all();return json({orders:results,test_mode:true});
 }catch{return json({error:"Unavailable"},503);}
}
