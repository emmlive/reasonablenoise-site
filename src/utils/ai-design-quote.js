// Stable garment IDs for public quote links. Do not treat these as stocked SKUs.
export const AI_GARMENTS = Object.freeze([
  Object.freeze({ id: "t-shirt", name: "T-shirt", topic: "DTF AI design T-shirt quote", description: "Everyday tees for personal artwork, events, teams and original designs." }),
  Object.freeze({ id: "hoodie", name: "Hoodie", topic: "DTF AI design hoodie quote", description: "Put your design on a hoodie; tell us your preferred color, fit and placement." }),
  Object.freeze({ id: "crewneck", name: "Crewneck sweatshirt", topic: "DTF AI design crewneck sweatshirt quote", description: "Request a crewneck sweatshirt with your artwork and preferred print placement." }),
]);

export function aiQuoteHref(id) {
  if (!AI_GARMENTS.some(garment => garment.id === id)) throw new Error("Unknown garment");
  return "/contact?topic=dtf&garment=" + encodeURIComponent(id);
}

export function aiGarmentFromQuery(params) {
  if (params.get("topic") !== "dtf" || params.getAll("garment").length !== 1) return undefined;
  return AI_GARMENTS.find(garment => garment.id === params.get("garment"));
}

export function aiGarmentFromTopic(topic) {
  return AI_GARMENTS.find(garment => garment.topic === topic);
}
