import { SHOP_SIZES, colorsForCollection, BASE_COLORS, shopVariantPath } from "../../src/utils/shop-feed-variants.js";
import {GENERATED_MOCKUPS} from "../../src/utils/shop-generated-mockups.js";
import {variantKey,resolveConfirmation} from "./shop-variant-inventory.js";
const ORIGIN = "https://reasonablenoise.com";
// Direct assets only. CSS recolor/composite previews are not standalone variant images.
// CI verifies this allowlist against the deployed source tree.
export const EXACT_MOCKUPS = Object.freeze([
 "/print-designs/pandauni-chest-logo/mockup-black.webp",
 "/print-designs/pandauni-chest-logo/mockup-white.webp",
 "/print-designs/pandauni-kindness/mockup-black.webp",
 "/print-designs/pandauni-kindness/mockup-white.webp",
 ...GENERATED_MOCKUPS,
]);
const exactImages = new Set(EXACT_MOCKUPS);
const slug = value => value.toLowerCase().replaceAll(" ","-");
function matchingImage(product,color) {
 const path="/print-designs/"+product.id+"/mockup-"+slug(color)+".webp";
 if(exactImages.has(path))return ORIGIN+path;
 if(Object.hasOwn(BASE_COLORS,product.id)&&BASE_COLORS[product.id]===color)return ORIGIN+product.mockup_path;
 return null;
}
function priceString(cents) {
 return Number.isSafeInteger(cents)&&cents>0&&cents<=100000?(cents/100).toFixed(2)+" USD":null;
}
// Input comes exclusively from the public catalog handler. No admin fields, customer data,
// hidden inventory, or payment integrations are included in either representation.
export function buildMerchantDraft(products, inventory=new Map(), now=Date.now()) {
 if(!Array.isArray(products))throw Error("Catalog unavailable");
 const records=[], variants=[];
 const seen=new Set();
 for(const p of products) {
  if(!p||!(/^[a-z0-9-]{1,80}$/.test(p.id))||seen.has(p.id)||typeof p.name!=="string"||!p.name.trim()||p.name.length>120||!["Holiday","Varsity","Future","Custom","PandaUni"].includes(p.collection)||p.mockup_path!=="/print-designs/"+p.id+"/product-mockup.webp"||!["in_stock","out_of_stock","unconfirmed"].includes(p.availability))throw Error("Invalid catalog");
  seen.add(p.id);
  for(const color of colorsForCollection(p.collection))for(const size of SHOP_SIZES) {
   const item_id="rn-"+p.id+"-"+slug(color)+"-"+slug(size);
   const image_url=matchingImage(p,color);
   const price=priceString(p.price_cents);
   // Product-level stock cannot prove that a specific size/color is on hand.
   const confirmation=resolveConfirmation(inventory.get(variantKey(p.id,size,color)),now);
   const availability=p.availability==="out_of_stock"||confirmation.status==="unavailable"?"out_of_stock":p.availability==="in_stock"&&confirmation.status==="available"?"in_stock":"unknown";
   const blockers=["quote_only","merchant_activation_deferred"];
   if(confirmation.status==="unconfirmed")blockers.push("variant_stock_unverified");
   if(!price)blockers.push("price_missing");
   if(!image_url)blockers.push("matching_image_missing");
   const url=ORIGIN+shopVariantPath(p.id,size,color);
   variants.push({item_id,product_id:p.id,name:p.name,collection:p.collection,color,size,price, catalog_availability:p.availability,availability,variant_confirmation:confirmation.status,confirmed_at:confirmation.confirmed_at,image_url,url,blockers});
   if(!price||!image_url)continue;
   records.push({
    item_id,group_id:"rn-"+p.id,listing_has_variations:true,variant_dict:{color,size},
    title:p.name+" — "+color+", "+size,
    description:p.name+" graphic T-shirt in "+color+", size "+size+". Illustrative garment mockup. Quote request only; garment availability and final price require confirmation.",
    url,brand:p.collection==="PandaUni"?"PandaUni":"ReasonableNoise",seller_name:"ReasonableNoise",
    image_url,price,availability,target_countries:["US"],
    is_eligible_search:false,is_eligible_checkout:false,is_ads_eligible:false
   });
  }
 }
 return {records,variants};
}

