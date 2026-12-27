import {readCollections} from "../lib/shop-collections.js";
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
function json(body,status=200,diagnostic){return new Response(JSON.stringify(body),{status,headers:{...headers,...(diagnostic?{"x-rn-catalog-status":diagnostic}:{})}});}
async function diagnose(db){
 if(!db||typeof db.prepare!=="function")return "binding_missing";
 try{await db.prepare("SELECT 1 AS ready").first();}catch{return "database_unreachable";}
 try{const table=await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'rn_shop_products'").first();return table?.name==="rn_shop_products"?"catalog_query_failed":"catalog_table_missing";}catch{return "schema_check_failed";}
}
export async function onRequestGet({env}){
 if(!env.RN_SHOP_CATALOG_DB)return json({available:false,products:[]},503,"binding_missing");
 try{
  const collections=await readCollections(env.RN_SHOP_CATALOG_DB);
  const open=new Set(collections.filter(c=>c.open).map(c=>c.collection));
  const {results}=await env.RN_SHOP_CATALOG_DB.prepare("SELECT id,name,collection,mockup_path,price_cents,availability FROM rn_shop_products WHERE visible = 1 ORDER BY collection,name,id").all();
  const products=results.filter(p=>open.has(p.collection)&&/^[a-z0-9-]{1,80}$/.test(p.id)&&typeof p.name==="string"&&p.name.length<=120&&["Holiday","Varsity","Future","Custom","PandaUni"].includes(p.collection)&&p.mockup_path==="/print-designs/"+p.id+"/product-mockup.webp"&&(p.price_cents===null||Number.isInteger(p.price_cents)&&p.price_cents>0&&p.price_cents<=100000)&&["unconfirmed","in_stock","out_of_stock"].includes(p.availability));
  return json({available:true,products,collections:collections.map(({collection,open})=>({collection,open}))},200,"ready");
 }catch{return json({available:false,products:[]},503,await diagnose(env.RN_SHOP_CATALOG_DB));}
}
export function onRequestPost(){return json({error:"Method not allowed"},405);}
