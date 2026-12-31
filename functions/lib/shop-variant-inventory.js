import {SHOP_SIZES,colorsForCollection} from "../../src/utils/shop-feed-variants.js";
export const CONFIRMATION_MS=7*24*60*60*1000;
export const variantKey=(id,size,color)=>JSON.stringify([id,size,color]);
export const validStatus=status=>["unconfirmed","available","unavailable"].includes(status);
export const validSelection=(product,size,color)=>product&&SHOP_SIZES.includes(size)&&colorsForCollection(product.collection).includes(color);
export function resolveConfirmation(row,now=Date.now()){
 if(!row||!validStatus(row.status)||row.status==="unconfirmed")return {status:"unconfirmed",confirmed_at:null};
 const t=Date.parse(row.confirmed_at);
 if(!Number.isFinite(t)||t>now||now-t>=CONFIRMATION_MS)return {status:"unconfirmed",confirmed_at:null};
 return {status:row.status,confirmed_at:row.confirmed_at};
}
// Optional additive readiness table; never infer stock from catalog labels or a missing schema.
export async function readVariantInventory(db){
 try{
  const {results}=await db.prepare("SELECT product_id,size,color,status,confirmed_at FROM rn_shop_variant_inventory").all();
  if(!Array.isArray(results))throw Error("Invalid inventory");
  return {available:true,rows:new Map(results.map(r=>[variantKey(r.product_id,r.size,r.color),r]))};
 }catch{return {available:false,rows:new Map()};}
}
