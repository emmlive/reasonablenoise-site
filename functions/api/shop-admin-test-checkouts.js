// Authorized, isolated test ledger only. No customer data or session URLs.
import {authorized} from "./shop-admin-catalog.js";
import {enabled,json} from "./shop-test-checkout.js";
export async function onRequestGet({request,env}){
 if(!await authorized(request,env))return json({error:"Unauthorized"},401);
 if(!enabled(request,env)||env.RN_SHOP_ADMIN_ENABLED!=="true")return json({error:"Unavailable"},503);
 try{const {results}=await env.RN_SHOP_CATALOG_DB.prepare("SELECT order_reference,cart_json,subtotal_cents,shipping_cents,tax_cents,total_cents,fulfillment,status,test_only,created_unix,paid_at FROM rn_shop_test_checkouts ORDER BY created_unix DESC,order_reference DESC LIMIT 50").all();return json({orders:results,test_only:true});}catch{return json({error:"Unavailable"},503);}
}
