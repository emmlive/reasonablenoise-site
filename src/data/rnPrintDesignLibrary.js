// RN approved 12 x 13 inch print-layout references.
// Admin reference metadata, not live storefront inventory or print-ready artwork.
// Source uploads contain opaque checkerboard pixels and require prepress review.
export const RN_PRINT_DESIGNS = Object.freeze([
  { id: "spirit-wildcats", name: "Spirit — Wildcats Pride", category: "School", shirt: "Heather gray", source: "IMG_9689(2).webp" },
  { id: "legends-senior-year", name: "Legends — Senior Year", category: "School", shirt: "White", source: "IMG_9688(2).webp" },
  { id: "victory-champions", name: "Victory — Class of 2025", category: "School", shirt: "White", source: "IMG_9687(2).webp" },
  { id: "ambition-rocket", name: "Ambition — Rocket", category: "School", shirt: "White", source: "IMG_9686 (1)(2).webp" },
  { id: "seasons-greetings", name: "Season's Greetings", category: "Holiday", shirt: "Cream", source: "IMG_9683(2).webp" },
  { id: "holiday-cheer", name: "Holiday Cheer", category: "Holiday", shirt: "Cream", source: "IMG_9682(2).webp" },
  { id: "holiday-hoots", name: "Holiday Hoots", category: "Holiday", shirt: "Heather gray", source: "IMG_9681(2).webp" },
  { id: "ginger-snap", name: "Ginger Snap", category: "Holiday", shirt: "Cream", source: "IMG_9680(2).webp" },
].map((design) => Object.freeze({
  ...design,
  printWidthInches: 12,
  printHeightInches: 13,
  targetWidthPixels: 3600,
  targetHeightPixels: 3900,
  prepressStatus: "review_required",
  printMasterReady: false,
  mockupStatus: "approved_visual_only",
})));
