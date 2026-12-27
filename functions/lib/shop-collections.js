export const COLLECTIONS = Object.freeze(["Holiday","Varsity","Future","Custom","PandaUni"]);
const central = new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"});
function validDate(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.slice(0,4)==="0000")return false;
 const d=new Date(value+"T00:00:00Z");
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
export function validCollectionPolicy(row){
 return Boolean(row&&COLLECTIONS.includes(row.collection)&&(
  (["open","closed"].includes(row.mode)&&row.starts_on===null&&row.ends_on===null)||
  (row.mode==="scheduled"&&validDate(row.starts_on)&&validDate(row.ends_on)&&row.starts_on<=row.ends_on)));
}
export function collectionIsOpen(row,now=new Date()){
 if(!validCollectionPolicy(row))return false;
 if(row.mode!=="scheduled")return row.mode==="open";
 const parts=Object.fromEntries(central.formatToParts(now).map(p=>[p.type,p.value]));
 const today=parts.year.padStart(4,"0")+"-"+parts.month+"-"+parts.day;
 return today>=row.starts_on&&today<=row.ends_on;
}
export async function readCollections(db,now=new Date()){
 const {results}=await db.prepare("SELECT collection,mode,starts_on,ends_on FROM rn_shop_collections").all();
 if(!Array.isArray(results)||results.length!==COLLECTIONS.length||!results.every(validCollectionPolicy)||new Set(results.map(r=>r.collection)).size!==COLLECTIONS.length)throw Error("Collection policy unavailable");
 return COLLECTIONS.map(collection=>{
  const row=results.find(r=>r.collection===collection);
  return {...row,open:collectionIsOpen(row,now)};
 });
}
