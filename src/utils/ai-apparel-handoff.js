// Public, non-sensitive quote preferences only. Never accept artwork, contact
// details, arbitrary text or remote URLs in the handoff.
import { AI_GARMENTS, aiGarmentFromQuery, aiQuoteHref } from "./ai-design-quote.js";

export const HANDOFF_ORIGIN = "https://reasonablenoise.com";
export const HANDOFF_PATH = "/api/ai-apparel-services";
const COLORS = Object.freeze({ white:"White", black:"Black", cream:"Cream", "heather-gray":"Heather gray", assorted:"Assorted" });
const PLACEMENTS = Object.freeze({ front:"Front", back:"Back", "front-back":"Front + Back", "left-chest":"Left chest", custom:"Sleeve / custom placement" });
const SIZES = Object.freeze(["XS","S","M","L","XL","2XL","3XL","assorted"]);
const FULFILLMENT = Object.freeze({ pickup:"Local pickup", shipping:"US shipping" });
const SOURCE = Object.freeze({ supplied:"ReasonableNoise supplies shirts", own:"Customer brings shirts", unsure:"Not sure yet" });
const ownValue = (map, key) => Object.hasOwn(map, key) ? map[key] : undefined;

export function parseAiApparelHandoff(params) {
  const one = key => params.getAll(key).length === 1 ? params.get(key) : null;
  if (one("source") !== "ai-agent" || one("topic") !== "dtf" || !aiGarmentFromQuery(params)) return null;
  const quantity = one("quantity");
  const size = one("size");
  const fulfillment = ownValue(FULFILLMENT, one("fulfillment"));
  const fields = {
    dtfQuantity: quantity && /^[1-9][0-9]{0,3}$/.test(quantity) ? quantity : undefined,
    dtfShirtColor: ownValue(COLORS, one("color")),
    dtfPrintPlacement: ownValue(PLACEMENTS, one("placement")),
    dtfShirtSource: ownValue(SOURCE, one("garment_source")),
  };
  const notes = [
    SIZES.includes(size) ? "Preferred size: " + (size === "assorted" ? "Assorted sizes (please specify)" : size) : "",
    fulfillment ? "Preferred fulfillment: " + fulfillment : "",
  ].filter(Boolean).join("\n");
  return { fields: Object.fromEntries(Object.entries(fields).filter(([,value])=>value!==undefined)), notes };
}

export function applyAiApparelHandoff(form, params) {
  const handoff = parseAiApparelHandoff(params);
  if (!handoff) return false;
  for (const [name,value] of Object.entries(handoff.fields)) {
    const field = form.elements[name];
    if (field) field.value = value;
  }
  if (handoff.notes && form.elements.message && !form.elements.message.value) form.elements.message.value = handoff.notes;
  return true;
}

export function buildAiApparelServices() {
  return {
    schema_version: "1.0",
    provider: { name:"ReasonableNoise", website: HANDOFF_ORIGIN },
    purpose:"Custom apparel printing using customer-provided artwork, including AI-generated designs the customer has rights to print.",
    service_area:"United States",
    status:"quote_only",
    discovery_page: HANDOFF_ORIGIN + "/print-your-ai-design/",
    services: AI_GARMENTS.map(g=>({
      id:g.id, name:g.name, description:g.description,
      quote_url: HANDOFF_ORIGIN + aiQuoteHref(g.id) + "&source=ai-agent",
      price:null, availability:"requires_confirmation",
    })),
    handoff:{
      method:"GET",
      action:"Open the selected quote_url in the customer's browser; append optional URL-encoded preferences. Review and submit only after the customer supplies contact details and confirms the request.",
      optional_query_parameters:{
        quantity:{type:"integer", minimum:1, maximum:9999, description:"Prefill limit only, not an order limit."},
        color:{enum:Object.keys(COLORS)},
        placement:{enum:Object.keys(PLACEMENTS)},
        size:{enum:[...SIZES]},
        fulfillment:{enum:Object.keys(FULFILLMENT)},
        garment_source:{enum:Object.keys(SOURCE)},
      },
      customer_review_required:true,
      automatic_submission_supported:false,
      personal_details_in_url:false,
      artwork_in_url:false,
      unknown_preferences:"Leave unspecified; customer can edit preferences and add details in the form.",
    },
    artwork:{
      optional:true, max_files:1, max_bytes:15*1024*1024,
      extensions:["png","jpg","jpeg","webp","pdf","svg","ai","eps","psd"],
      submission:"Customer attaches a local file on the secure quote form and completes its security check; no remote URL import.",
      review_required:true,
    },
    fulfillment:{options:["Local pickup","US shipping"], cost:"confirmed_in_quote"},
    payment:{collected_at_quote:false, online_checkout_enabled:false, final_price:"confirmed_in_quote"},
    merchant_platform_integration:false,
  };
}
