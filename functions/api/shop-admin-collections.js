import {authorized} from "./shop-admin-catalog.js";
import {readCollections,validCollectionPolicy} from "../lib/shop-collections.js";
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
export async function onRequestGet({request,env}){
 if(!await authorized(request,env))return json({error:"Unauthorized"},401);
 if(env.RN_SHOP_ADMIN_ENABLED!=="true"||!env.RN_SHOP_CATALOG_DB)return json({error:"Unavailable"},503);
 try{return json({collections:await readCollections(env.RN_SHOP_CATALOG_DB)});}catch{return json({error:"Unavailable"},503);}
}
export async function onRequestPost({request,env}){
 if(!await authorized(request,env))return json({error:"Unauthorized"},401);
 if(env.RN_SHOP_ADMIN_ENABLED!=="true"||!env.RN_SHOP_CATALOG_DB)return json({error:"Unavailable"},503);
 if(request.headers.get("origin")!==new URL(request.url).origin||!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"Invalid request"},403);
 let p;try{const raw=await request.text();if(raw.length>1024)return json({error:"Too large"},413);p=JSON.parse(raw);}catch{return json({error:"Invalid JSON"},400);}
 if(!validCollectionPolicy(p))return json({error:"Invalid collection policy"},400);
 try{
  const db=env.RN_SHOP_CATALOG_DB;
  await readCollections(db);
  const saved=await db.prepare("UPDATE rn_shop_collections SET mode=?,starts_on=?,ends_on=? WHERE collection=?").bind(p.mode,p.starts_on,p.ends_on,p.collection).run();
  if(saved.meta?.changes!==1)return json({error:"Unable to save collection"},503);
  return json({success:true});
 }catch{return json({error:"Unable to save collection"},503);}
}
