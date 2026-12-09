const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers});}
export async function authorized(request,env){
 const expected=env.RN_SHOP_ADMIN_TOKEN;
 const supplied=request.headers.get("x-rn-shop-admin-token");
 if(typeof expected!=="string"||expected.length<32||!supplied||supplied.length>512)return false;
 const enc=new TextEncoder();
 const a=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(expected)));
 const b=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(supplied)));
 let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a[i]^b[i];return mismatch===0;
}
function valid(p){return p&&typeof p.id==="string"&&/^[a-z0-9-]{1,80}$/.test(p.id)&&typeof p.name==="string"&&p.name.trim().length>0&&p.name.length<=120&&["Holiday","Varsity","Future","Custom","PandaUni"].includes(p.collection)&&(p.price_cents===null||Number.isInteger(p.price_cents)&&p.price_cents>0&&p.price_cents<=100000)&&["unconfirmed","in_stock","out_of_stock"].includes(p.availability)&&typeof p.visible==="boolean"&&(!p.visible||p.availability!=="in_stock"||p.price_cents!==null);}
export async function onRequestGet({request,env}){
 if(!await authorized(request,env))return json({error:"Unauthorized"},401);
 if(env.RN_SHOP_ADMIN_ENABLED!=="true"||!env.RN_SHOP_CATALOG_DB)return json({error:"Unavailable"},503);
 try{const {results}=await env.RN_SHOP_CATALOG_DB.prepare("SELECT id,name,collection,mockup_path,price_cents,availability,visible,updated_at FROM rn_shop_products ORDER BY collection,name,id").all();return json({products:results});}catch{return json({error:"Unavailable"},503);}
}
export async function onRequestPost({request,env}){
 if(!await authorized(request,env))return json({error:"Unauthorized"},401);
 if(env.RN_SHOP_ADMIN_ENABLED!=="true"||!env.RN_SHOP_CATALOG_DB)return json({error:"Unavailable"},503);
 if(request.headers.get("origin")!==new URL(request.url).origin||!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"Invalid request"},403);
 try{
 const raw=await request.text();if(raw.length>8192)return json({error:"Too large"},413);
 let p;try{p=JSON.parse(raw)}catch{return json({error:"Invalid JSON"},400)}
 if(!valid(p))return json({error:"Invalid product"},400);
 await env.RN_SHOP_CATALOG_DB.prepare("INSERT INTO rn_shop_products (id,name,collection,mockup_path,price_cents,availability,visible) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,collection=excluded.collection,price_cents=excluded.price_cents,availability=excluded.availability,visible=excluded.visible,updated_at=CURRENT_TIMESTAMP").bind(p.id,p.name.trim(),p.collection,"/print-designs/"+p.id+"/product-mockup.webp",p.price_cents,p.availability,p.visible?1:0).run();
 return json({success:true});
 }catch{return json({error:"Unable to save product"},503);}
}
