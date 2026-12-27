import {readCollections} from "../lib/shop-collections.js";
const PRODUCTS = Object.freeze({
  reindeer: "Season's Greetings Tee",
  bear: "Holiday Cheer Tee",
  owl: "Holiday Hoots Tee",
  gingerbread: "Ginger Snap Tee",
});
const COLORS = new Set(["white", "cream", "heather-gray"]);
const SIZES = new Set(["S", "M", "L", "XL", "2XL"]);
const UNIT_CENTS = 2400;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function validateCart(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 12) return null;
  const rows = [];
  let totalUnits = 0;
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const { id, size, color, quantity } = entry;
    if (!Object.hasOwn(PRODUCTS, id) || !SIZES.has(size) || !COLORS.has(color)) return null;
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 12) return null;
    totalUnits += quantity;
    if (totalUnits > 12) return null;
    rows.push({ id, size, color, quantity });
  }
  return rows;
}


function checkoutMode(env) {
  const key = String(env.STRIPE_SECRET_KEY || "");
  if (env.RN_HOLIDAY_CHECKOUT_ENABLED !== "true") return "off";
  if (/^sk_test_[A-Za-z0-9]+$/.test(key)) return "test";
  // Fail closed: enabling live checkout takes independent, deliberate release
  // attestations AND an order ledger and separate webhook signing secret.
  if (/^sk_live_[A-Za-z0-9]+$/.test(key) &&
      env.RN_HOLIDAY_LIVE_CHECKOUT_ENABLED === "true" &&
      env.RN_HOLIDAY_LIVE_RELEASE_VERIFIED === "true" &&
      env.RN_HOLIDAY_INVENTORY_APPROVED === "true" &&
      env.RN_HOLIDAY_FULFILLMENT_APPROVED === "true" &&
      env.RN_HOLIDAY_TAX_APPROVED === "true" &&
      env.RN_HOLIDAY_ORDERS_DB &&
      /^whsec_[A-Za-z0-9]+$/.test(String(env.RN_HOLIDAY_WEBHOOK_SECRET || ""))) return "live";
  return "off";
}

async function inspectOrderLedger(env) {
  // Only fixed status codes. Never return data rows, SQL errors or credentials.
  if (!env?.RN_HOLIDAY_ORDERS_DB || typeof env.RN_HOLIDAY_ORDERS_DB.prepare !== "function") {
    return { ready: false, status: "binding_missing" };
  }
  try {
    const row = await env.RN_HOLIDAY_ORDERS_DB.prepare(
      "SELECT order_reference, session_id, cart_json, expected_subtotal_cents, status, event_id FROM holiday_orders LIMIT 1"
    ).first();
    if (row === null || (row !== null && typeof row === "object")) {
      return { ready: true, status: "ready" };
    }
  } catch {
    // A missing table or failed query is not payment-ready.
  }
  return { ready: false, status: "query_unavailable" };
}
async function hasReadyOrderLedger(env) {
  return (await inspectOrderLedger(env)).ready;
}

export async function onRequestGet({ env }) {
  // Read-only production binding verification, independent of payment flags.
  // Never return order rows, SQL errors, credentials or customer information.
  const health = await inspectOrderLedger(env);
  let checkoutReady = false;
  if (health.ready && checkoutMode(env) === "live") {
    try { checkoutReady = (await readCollections(env.RN_SHOP_CATALOG_DB)).some(c => c.collection === "Holiday" && c.open); } catch {}
  }
  return json({ checkoutReady, ordersDbReady: health.ready, ordersDbStatus: health.status });
}

export async function onRequestPost({ request, env }) {
  const mode = checkoutMode(env);
  if (mode === "off" || (mode === "live" && !await hasReadyOrderLedger(env))) {
    return json({ error: "Holiday checkout is not available yet." }, 503);
  }
  const siteUrl = String(env.SITE_URL || "https://reasonablenoise.com").replace(/\/$/, "");
  let siteOrigin;
  try {
    siteOrigin = new URL(siteUrl).origin;
  } catch {
    return json({ error: "Checkout configuration error." }, 503);
  }
  if (request.headers.get("origin") !== siteOrigin) {
    return json({ error: "Invalid checkout origin." }, 403);
  }
  if (!String(request.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) {
    return json({ error: "JSON required." }, 415);
  }
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 4096) return json({ error: "Cart is too large." }, 413);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const items = validateCart(body?.items);
  if (!items) return json({ error: "Choose valid shirt designs, sizes, colors and quantities." }, 400);

  try {
    if (!(await readCollections(env.RN_SHOP_CATALOG_DB)).some(c => c.collection === "Holiday" && c.open)) return json({error:"The holiday collection is closed."},409);
  } catch { return json({error:"Collection availability unavailable."},503); }

  const reference = "RNH-" + crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("success_url", siteUrl + "/holiday-order-return?session_id={CHECKOUT_SESSION_ID}");
  params.set("cancel_url", siteUrl + "/holiday-shirts?checkout=cancelled");
  params.set("client_reference_id", reference);
  params.set("billing_address_collection", "auto");
  params.set("phone_number_collection[enabled]", "true");
  params.set("shipping_address_collection[allowed_countries][0]", "US");
  params.set("shipping_options[0][shipping_rate_data][type]", "fixed_amount");
  params.set("shipping_options[0][shipping_rate_data][fixed_amount][amount]", "999");
  params.set("shipping_options[0][shipping_rate_data][fixed_amount][currency]", "usd");
  params.set("shipping_options[0][shipping_rate_data][display_name]", "Standard US shipping");
  params.set("metadata[source]", "reasonablenoise");
  params.set("metadata[order_type]", mode === "live" ? "holiday_shirt" : "holiday_shirt_test");
  params.set("metadata[order_reference]", reference);
  params.set("metadata[fulfillment_status]", "manual_review_only");
  // Only immediate card payments; deferred methods need a separate review.
  if (mode === "live") {
    params.set("payment_method_types[0]", "card");
    params.set("automatic_tax[enabled]", "true");
  }
  items.forEach(({ id, size, color, quantity }, i) => {
    const prefix = `line_items[${i}]`;
    params.set(`${prefix}[quantity]`, String(quantity));
    params.set(`${prefix}[price_data][currency]`, "usd");
    params.set(`${prefix}[price_data][unit_amount]`, String(UNIT_CENTS));
    params.set(`${prefix}[price_data][product_data][name]`, PRODUCTS[id] + " — " + size + " / " + color);
    params.set(`${prefix}[price_data][product_data][description]`, "Seasonal holiday T-shirt; artwork subject to print approval.");
  });

  if (mode === "live") {
    // Store the exact server-validated cart BEFORE a payment session can exist.
    // Stripe metadata is a reference, not the order's source of truth.
    try {
      await env.RN_HOLIDAY_ORDERS_DB.prepare(
        "INSERT INTO holiday_orders (order_reference, cart_json, expected_subtotal_cents, status) VALUES (?, ?, ?, 'pending')"
      ).bind(reference, JSON.stringify(items), items.reduce((n, row) => n + row.quantity * UNIT_CENTS, 0)).run();
    } catch {
      return json({ error: "Order storage unavailable. No payment was started." }, 503);
    }
  }

  let response;
  try {
    response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        authorization: "Bearer " + env.STRIPE_SECRET_KEY,
        "content-type": "application/x-www-form-urlencoded",
        "idempotency-key": reference,
      },
      body: params.toString(),
    });
  } catch {
    return json({ error: "Unable to start checkout. Please try again." }, 502);
  }
  if (!response.ok) return json({ error: "Unable to start checkout. Please try again." }, 502);
  const session = await response.json();
  if (!/^https:\/\/checkout\.stripe\.com\//.test(String(session?.url || ""))) {
    return json({ error: "Invalid checkout destination." }, 502);
  }
  if (mode === "live") {
    if (typeof session.id !== "string" || !/^cs_live_[A-Za-z0-9]+$/.test(session.id)) {
      return json({ error: "Checkout session verification failed." }, 502);
    }
    try {
      const saved = await env.RN_HOLIDAY_ORDERS_DB.prepare(
        "UPDATE holiday_orders SET session_id = ? WHERE order_reference = ? AND status = 'pending' AND session_id IS NULL"
      ).bind(session.id, reference).run();
      if (saved.meta?.changes !== 1) throw new Error("order not updated");
    } catch {
      // Never hand out a payment URL whose order cannot be reconciled.
      return json({ error: "Order verification unavailable. No payment link issued." }, 503);
    }
  }
  return json({ url: session.url });
}

export const __holidayTest = { validateCart, PRODUCTS, UNIT_CENTS, checkoutMode };
