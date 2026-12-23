// Isolated holiday Stripe handler. Never modify or route via sticker webhook.
// Payment confirmation comes ONLY from a verified Stripe event, never a return URL.
function json(data, status=200) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type":"application/json; charset=utf-8", "cache-control":"no-store" } });
}
function parseHeader(header) {
  const parts = String(header || "").split(",");
  const t = parts.find(p => p.trim().startsWith("t="))?.trim().slice(2);
  const signatures = parts.filter(p => p.trim().startsWith("v1=")).map(p => p.trim().slice(3));
  return { t, signatures };
}
async function signed(raw, header, secret, now=Date.now()) {
  if (!/^whsec_[A-Za-z0-9]+$/.test(String(secret || ""))) return false;
  const {t, signatures} = parseHeader(header);
  const seconds = Number(t);
  if (!/^\d{10}$/.test(String(t || "")) || !Number.isSafeInteger(seconds) ||
      Math.abs(now/1000-seconds) > 300 || !signatures.length) return false;
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, bytes.encode(t + "." + raw));
  const hex = [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
  return signatures.some(sig => /^[a-f0-9]{64}$/.test(sig) &&
    sig.length === hex.length && [...sig].reduce((m,c,i)=>m|(c.charCodeAt(0)^hex.charCodeAt(i)),0) === 0);
}
function isPaidHoliday(event) {
  const session = event?.data?.object;
  const reference = session?.metadata?.order_reference;
  return event?.object === "event" &&
    event?.livemode === true &&
    ["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event?.type) &&
    session?.object === "checkout.session" &&
    session?.mode === "payment" &&
    session?.payment_status === "paid" &&
    session?.currency === "usd" &&
    session?.metadata?.source === "reasonablenoise" &&
    session?.metadata?.order_type === "holiday_shirt" &&
    session?.client_reference_id === reference &&
    /^RNH-[A-F0-9]{16}$/.test(String(reference || "")) &&
    /^cs_live_[A-Za-z0-9]+$/.test(String(session?.id || "")) &&
    Number.isSafeInteger(session?.amount_subtotal) &&
    session.amount_subtotal >= 2400 &&
    session.amount_subtotal <= 28800 &&
    Number.isSafeInteger(session?.amount_total) &&
    session.amount_total >= session.amount_subtotal &&
    typeof event?.id === "string" &&
    /^evt_[A-Za-z0-9]+$/.test(event.id);
}
// Shipping is retained for manual production/fulfillment review, never exposed via the public status API.
function fulfillmentDetails(session) {
  const shipping = session?.collected_information?.shipping_details || session?.shipping_details || {};
  const address = shipping.address || {};
  const safe = (value, length=160) => String(value ?? "").slice(0, length).trim();
  const country = safe(address.country, 2).toUpperCase();
  const line1 = safe(address.line1, 200);
  const city = safe(address.city, 100);
  const state = safe(address.state, 100);
  const postalCode = safe(address.postal_code, 20);
  const complete = country === "US" && !!line1 && !!city && !!state && !!postalCode;
  return {
    shippingName: safe(shipping.name || session?.customer_details?.name),
    shippingAddressJson: complete ? JSON.stringify({
      line1, line2: safe(address.line2, 200), city, state,
      postal_code: postalCode, country
    }) : null,
    customerPhone: safe(session?.customer_details?.phone, 40),
    amountTaxCents: Number.isSafeInteger(session?.total_details?.amount_tax) ? session.total_details.amount_tax : null,
    amountShippingCents: Number.isSafeInteger(session?.total_details?.amount_shipping) ? session.total_details.amount_shipping : null,
    paymentIntentId: /^pi_[A-Za-z0-9]+$/.test(String(session?.payment_intent || "")) ? session.payment_intent : null,
    fulfillmentStatus: complete ? "manual_review" : "needs_shipping_review"
  };
}
export async function onRequestPost({request,env}) {
  // Holiday payments cannot be started while this release gate is OFF.
  // Acknowledge other Stripe checkout sessions without modifying sticker orders
  // or accumulating retries during isolated webhook registration.
  if (env.RN_HOLIDAY_LIVE_RELEASE_VERIFIED !== "true") {
    return json({received:true,disabled:true});
  }
  if (!env.RN_HOLIDAY_ORDERS_DB || !env.RN_HOLIDAY_WEBHOOK_SECRET) {
    return json({error:"Holiday webhook unavailable"},503);
  }
  const raw = await request.text();
  if (raw.length > 65536) return json({error:"Payload too large"},413);
  if (!(await signed(raw,request.headers.get("stripe-signature"),env.RN_HOLIDAY_WEBHOOK_SECRET)))
    return json({error:"Invalid signature"},400);
  let event;
  try { event=JSON.parse(raw); } catch { return json({error:"Invalid event"},400); }
  if (!["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event?.type))
    return json({received:true,ignored:true});
  const session = event?.data?.object;
  // Signed Stripe events for the existing sticker and other stores are not ours.
  // Return 200 so their own handlers continue without Stripe retry noise.
  if (session?.metadata?.order_type !== "holiday_shirt") {
    return json({received:true,ignored:true});
  }
  if (session?.payment_status !== "paid") return json({received:true,pending:true});
  if (!isPaidHoliday(event)) return json({error:"Unrecognized paid holiday event"},400);
  const ref = session.metadata.order_reference;
  try {
    const db = env.RN_HOLIDAY_ORDERS_DB;
    const order = await db.prepare("SELECT session_id, expected_subtotal_cents, status FROM holiday_orders WHERE order_reference = ?").bind(ref).first();
    if (!order || order.session_id !== session.id || order.expected_subtotal_cents !== session.amount_subtotal)
      return json({error:"Order verification failed"},503);
    if (order.status === "paid") return json({received:true,duplicate:true});
    // D1 conditional UPDATE is atomic; exactly one paid transition wins.
    const details = fulfillmentDetails(session);
    const written = await db.prepare(
      "UPDATE holiday_orders SET status = 'paid', paid_at = CURRENT_TIMESTAMP, event_id = ?, amount_total_cents = ?, customer_email = ?, customer_phone = ?, shipping_name = ?, shipping_address_json = ?, amount_tax_cents = ?, amount_shipping_cents = ?, payment_intent_id = ?, fulfillment_status = ? WHERE order_reference = ? AND session_id = ? AND expected_subtotal_cents = ? AND status = 'pending'"
    ).bind(event.id, session.amount_total,
      String(session.customer_details?.email || session.customer_email || "").slice(0,254),
      details.customerPhone, details.shippingName, details.shippingAddressJson,
      details.amountTaxCents, details.amountShippingCents,
      details.paymentIntentId, details.fulfillmentStatus,
      ref, session.id, session.amount_subtotal).run();
    if (written.meta?.changes !== 1) return json({error:"Payment transition unavailable"},503);
    return json({received:true});
  } catch {
    return json({error:"Order storage temporarily unavailable"},503);
  }
}
export const __holidayWebhookTest={signed,isPaidHoliday,fulfillmentDetails};
