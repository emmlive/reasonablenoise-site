// Read-only public production smoke verification. No orders, payments, or mutations.
import { strict as assert } from "node:assert";
const root = process.env.RN_HOSTED_ORIGIN || "https://reasonablenoise.com";
const results = [];
async function read(path) {
  const url = new URL(path, root);
  if (url.origin !== new URL(root).origin) throw new Error("Cross-origin URL blocked");
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: { "user-agent": "RNHostedAcceptance/1.0 (read-only)" },
  });
  const text = await response.text();
  return { status: response.status, location: response.headers.get("location") || "", text };
}
async function check(name, task) {
  try {
    const detail = await task();
    results.push({ name, status: "PASS", detail });
    console.log("PASS " + name + " — " + detail);
  } catch (error) {
    results.push({ name, status: "FAIL", detail: String(error.message || error) });
    console.error("FAIL " + name + " — " + String(error.message || error));
  }
}
await check("Homepage responds", async () => {
  const r=await read("/");
  assert.equal(r.status,200);
  assert.match(r.text,/ReasonableNoise/i);
  return "HTTP 200";
});
await check("Holiday shop and order request are present", async () => {
  const r=await read("/holiday-shirts/");
  assert.equal(r.status,200);
  assert.match(r.text,/Holiday shopping bag/);
  assert.match(r.text,/Request these shirts/);
  assert.match(r.text,/print-designs\/seasons-greetings\/product-mockup\.webp/);
  assert.doesNotMatch(r.text,/sk_live_[a-zA-Z0-9]+/);
  return "HTTP 200, storefront and non-payment request CTA present";
});
await check("Approved premium holiday mockup is reachable", async () => {
  const r=await read("/print-designs/seasons-greetings/product-mockup.webp");
  assert.equal(r.status,200);
  return "HTTP 200";
});
await check("Holiday checkout remains fail-closed until live readiness", async () => {
  const r=await read("/api/holiday-checkout");
  assert.equal(r.status,200);
  const data=JSON.parse(r.text);
  assert.equal(data.checkoutReady,false);
  assert.ok(["ready","binding_missing","query_unavailable"].includes(data.ordersDbStatus),"Unexpected D1 diagnostic status");
  assert.equal(data.ordersDbReady,true,"Holiday D1 runtime failure: "+data.ordersDbStatus);
  assert.equal(data.ordersDbStatus,"ready");
  assert.deepEqual(Object.keys(data).sort(),["checkoutReady","ordersDbReady","ordersDbStatus"]);
  return "HTTP 200, holiday D1 accessible, payments disabled";
});
await check("Existing DTF quote page responds", async () => {
  const r=await read("/dtf-shirts/");
  assert.equal(r.status,200);
  assert.match(r.text,/DTF/i);
  return "HTTP 200";
});
await check("Admin orders UI is protected from unauthenticated public access", async () => {
  const r=await read("/admin-orders/");
  const exposed = r.status===200 && /<title>\s*Admin Orders\s*\|\s*ReasonableNoise/i.test(r.text);
  assert.equal(exposed,false,"Admin HTML directly accessible without an Access challenge");
  assert.ok([200,301,302,303,307,308,401,403].includes(r.status),"Unexpected status: "+r.status);
  return "HTTP "+r.status+", not directly exposing admin HTML";
});
await check("Admin library not publicly readable without authentication", async () => {
  const r=await read("/admin-orders/");
  assert.ok(!(r.status===200 && /id="print-design-library"/.test(r.text)),
    "Library UI exposed directly without an authentication challenge");
  return "Unauthenticated protection evaluated";
});
console.log("\n" + JSON.stringify(results,null,2));
if (results.some(x=>x.status==="FAIL")) process.exitCode=1;
