import {authorized} from "./shop-admin-catalog.js";
import {SHOP_SIZES,colorsForCollection} from "../../src/utils/shop-feed-variants.js";
import {validSelection,validStatus,variantKey,resolveConfirmation} from "../lib/shop-variant-inventory.js";
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","x-robots-tag":"noindex, nofollow"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const validId=id=>typeof id==="string"&&/^[a-z0-9-]{1,80}$/.test(id);
async function access(request,env){
 if(!await authorized(request,env))return json({error:"Unauthorized"},401);
 if(env.RN_SHOP_ADMIN_ENABLED!=="true"||!env.RN_SHOP_CATALOG_DB)return json({error:"Unavailable"},503);
 return null;
}
async function product(db,id){
 return db.prepare("SELECT id,collection,availability FROM rn_shop_products WHERE id=?").bind(id).first();
}
export async function onRequestGet({request,env}){
 const denied=await access(request,env);if(denied)return denied;
 const params=new URL(request.url).searchParams,id=params.get("product");
 if(params.getAll("product").length!==1||!validId(id))return json({error:"Invalid product"},400);
 try{
  const db=env.RN_SHOP_CATALOG_DB,p=await product(db,id);
  if(!p)return json({error:"Product not found"},404);
  const {results}=await db.prepare("SELECT product_id,size,color,status,confirmed_at FROM rn_shop_variant_inventory WHERE product_id=?").bind(id).all();
  const rows=new Map(results.map(r=>[variantKey(id,r.size,r.color),r]));
  const variants=colorsForCollection(p.collection).flatMap(color=>SHOP_SIZES.map(size=>({size,color,...resolveConfirmation(rows.get(variantKey(id,size,color)))})));
  return json({product_id:id,variants});
 }catch{return json({error:"Variant inventory unavailable"},503);}
}
export async function onRequestPost({request,env}){
 const denied=await access(request,env);if(denied)return denied;
 if(request.headers.get("origin")!==new URL(request.url).origin||!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"Invalid request"},403);
 try{
  const raw=await request.text();if(raw.length>1024)return json({error:"Too large"},413);
  let data;try{data=JSON.parse(raw)}catch{return json({error:"Invalid JSON"},400);}
  if(!data||!validId(data.product_id)||!validStatus(data.status)||Object.keys(data).some(k=>!["product_id","size","color","status"].includes(k)))return json({error:"Invalid variant"},400);
  const db=env.RN_SHOP_CATALOG_DB,p=await product(db,data.product_id);
  if(!p)return json({error:"Product not found"},404);
  if(!validSelection(p,data.size,data.color))return json({error:"Invalid variant"},400);
  // Re-check collection under the write to avoid recording an obsolete color selection.
  const confirmed_at=new Date().toISOString();
  const result=await db.prepare("INSERT INTO rn_shop_variant_inventory (product_id,size,color,status,confirmed_at) SELECT id,?,?,?,? FROM rn_shop_products WHERE id=? AND collection=? ON CONFLICT(product_id,size,color) DO UPDATE SET status=excluded.status,confirmed_at=excluded.confirmed_at").bind(data.size,data.color,data.status,confirmed_at,p.id,p.collection).run();
  if(result.meta?.changes!==1)return json({error:"Product changed; reload"},409);
  return json({success:true});
 }catch{return json({error:"Unable to save variant availability"},503);}
}
