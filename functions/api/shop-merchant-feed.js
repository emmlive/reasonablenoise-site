import {onRequestGet as publicCatalog} from "./shop-catalog.js";
import {buildMerchantDraft} from "../lib/shop-merchant-feed.js";
import {readVariantInventory} from "../lib/shop-variant-inventory.js";
const headers={"cache-control":"no-store","x-content-type-options":"nosniff","x-robots-tag":"noindex, nofollow","x-rn-merchant-feed":"draft-only"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,"content-type":"application/json; charset=utf-8"}});
export async function onRequestGet({request,env}) {
 const params=new URL(request.url).searchParams;
 const format=params.get("format")||"jsonl";
 if(params.getAll("format").length>1||!["jsonl","readiness"].includes(format))return json({error:"Unsupported feed format"},400);
 try {
  const response=await publicCatalog({env});
  if(!response.ok)return json({error:"Catalog unavailable; no feed snapshot generated."},503);
  const catalog=await response.json();
  if(catalog.available!==true||!Array.isArray(catalog.products))return json({error:"Catalog unavailable; no feed snapshot generated."},503);
  const inventory=await readVariantInventory(env.RN_SHOP_CATALOG_DB);
  const {records,variants}=buildMerchantDraft(catalog.products,inventory.rows);
  if(format==="readiness")return json({
   status:"draft_only",merchant_submission_ready:false,search_enabled:false,checkout_enabled:false,ads_enabled:false,
   inventory_data_available:inventory.available,confirmed_variants:variants.filter(v=>v.variant_confirmation!=="unconfirmed").length,unconfirmed_variants:variants.filter(v=>v.variant_confirmation==="unconfirmed").length,
   currency:"USD",catalog_products:catalog.products.length,variant_count:variants.length,draft_rows:records.length,
   missing_price:variants.filter(v=>!v.price).length,missing_matching_image:variants.filter(v=>!v.image_url).length,
   variants
  });
  // Empty catalog is distinct from failure. Never publish an empty success on database faults.
  return new Response(records.map(r=>JSON.stringify(r)).join("\n")+(records.length?"\n":""),{headers:{...headers,"content-type":"application/x-ndjson; charset=utf-8"}});
 }catch{return json({error:"Catalog unavailable; no feed snapshot generated."},503);}
}
export function onRequestPost(){return json({error:"Method not allowed"},405);}

