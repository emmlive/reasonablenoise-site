const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers});}
export async function onRequestGet({env}){
 if(!env.RN_SHOP_CATALOG_DB)return json({available:false,products:[]},503);
 try{
  const {results}=await env.RN_SHOP_CATALOG_DB.prepare("SELECT id,name,collection,mockup_path,price_cents,availability FROM rn_shop_products WHERE visible = 1 ORDER BY collection,name,id").all();
  const products=results.filter(p=>/^[a-z0-9-]{1,80}$/.test(p.id)&&typeof p.name==="string"&&p.name.length<=120&&["Holiday","Varsity","Future","Custom"].includes(p.collection)&&p.mockup_path==="/print-designs/"+p.id+"/product-mockup.webp"&&(p.price_cents===null||Number.isInteger(p.price_cents)&&p.price_cents>0&&p.price_cents<=100000)&&["unconfirmed","in_stock","out_of_stock"].includes(p.availability));
  return json({available:true,products});
 }catch{return json({available:false,products:[]},503);}
}
export function onRequestPost(){return json({error:"Method not allowed"},405);}
