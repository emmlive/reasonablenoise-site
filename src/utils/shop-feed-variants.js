// Stable storefront variant vocabulary and approved mockup reference colors.
export const SHOP_SIZES = Object.freeze(["S","M","L","XL","2XL"]);
export const SHOP_COLORS = Object.freeze(["White","Cream","Heather gray","Black"]);
export const BASE_COLORS = Object.freeze({"pandauni-chest-logo":"Black","pandauni-classic":"White","pandauni-nature-wave":"Black","legends-senior-year":"Heather gray","spirit-wildcats":"Navy","victory-champions":"Black","ambition-rocket":"White","seasons-greetings":"Red","holiday-cheer":"White","holiday-hoots":"Dark green","ginger-snap":"Black"});
export function colorsForCollection(collection) {
 return collection==="PandaUni"?["White","Black"]:["White","Cream","Heather gray"];
}
export function parseShopVariantLink(params) {
 const keys=["product","size","color"];
 if(!keys.some(key=>params.has(key)))return null;
 if(keys.some(key=>params.getAll(key).length!==1))return null;
 const id=params.get("product"),size=params.get("size"),color=params.get("color");
 if(!/^[a-z0-9-]{1,80}$/.test(id||"")||!SHOP_SIZES.includes(size)||!SHOP_COLORS.includes(color))return null;
 return {id,size,color};
}
export function shopVariantPath(id,size,color) {
 const params=new URLSearchParams({product:id,size,color});
 return "/shop/?"+params.toString();
}
