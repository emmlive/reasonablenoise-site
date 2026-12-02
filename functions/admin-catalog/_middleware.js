// Defense in depth for the static catalog admin page on Cloudflare Pages.
// Cloudflare Zero Trust Access must ALSO protect this route at the edge.
// Scoped to /admin-catalog/ only; does not wrap storefront, Stripe or other APIs.
import { verifyCatalogAdminAccess } from "../api/admin-products.js";

const privateHeaders = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "no-store, max-age=0",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "x-content-type-options": "nosniff",
};

function deny(status) {
  return new Response(status === 503
    ? "Catalog administration is not available."
    : "Administrator authentication required.", {
    status,
    headers: privateHeaders,
  });
}

export async function onRequest(context) {
  const { request, env, next } = context;
  if (!request || !env) return deny(503);
  if (request.method !== "GET" && request.method !== "HEAD") return deny(405);
  // All routes under /admin-catalog/ must fail closed until deliberately enabled.
  if (env.RN_CATALOG_ADMIN_ENABLED !== "true" ||
      !env.RN_CATALOG_DB?.prepare || !env.RN_CATALOG_DB?.batch) {
    return deny(503);
  }
  const actor = await verifyCatalogAdminAccess(request, env);
  if (!actor) return deny(401);
  if (typeof next !== "function") return deny(503);
  try {
    const response = await next();
    const guarded = new Response(response.body, response);
    guarded.headers.set("cache-control", "no-store, max-age=0");
    guarded.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
    guarded.headers.set("x-content-type-options", "nosniff");
    return guarded;
  } catch (_) {
    return deny(503);
  }
}
