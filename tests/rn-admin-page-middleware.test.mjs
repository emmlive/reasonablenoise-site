import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { onRequest } from "../functions/admin-catalog/_middleware.js";

const domain = "rn-admin-page-test.cloudflareaccess.com";
const aud = "catalog-page-test-audience";
const email = "owner@example.invalid";
const source = readFileSync(new URL("../functions/admin-catalog/_middleware.js", import.meta.url), "utf8");
const originalPage = readFileSync(new URL("../src/pages/admin-catalog.astro", import.meta.url), "utf8");
const originalPreviewMiddleware = readFileSync(new URL("../functions/api/_middleware.js", import.meta.url), "utf8");
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");

function environment(enabled = "true") {
  return {
    RN_CATALOG_ADMIN_ENABLED: enabled,
    RN_CATALOG_DB: { prepare() {}, batch() {} },
    RN_ACCESS_TEAM_DOMAIN: domain,
    RN_ACCESS_AUD: aud,
    RN_CATALOG_ADMIN_EMAILS: email,
  };
}
function context(env, token = "", method = "GET", callback = null) {
  let nextCalled = 0;
  return {
    context: {
      request: new Request("https://reasonablenoise-catalog-isolated.pages.dev/admin-catalog/", {
        method, headers: token ? { "cf-access-jwt-assertion": token } : {},
      }),
      env,
      async next() { nextCalled++; return callback ? callback() : new Response("<main>admin</main>", { headers: { "content-type": "text/html" } }); },
    },
    calls: () => nextCalled,
  };
}
async function jwt() {
  const keypair = await webcrypto.subtle.generateKey({
    name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256",
  }, true, ["sign", "verify"]);
  const jwk = await webcrypto.subtle.exportKey("jwk", keypair.publicKey);
  jwk.kid = "test-kid";
  const message = [b64({ alg: "RS256", kid: jwk.kid }), b64({
    iss: "https://" + domain, aud, email, exp: Math.floor(Date.now() / 1000) + 600,
  })].join(".");
  const signature = await webcrypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", keypair.privateKey, new TextEncoder().encode(message),
  );
  return { token: message + "." + Buffer.from(signature).toString("base64url"), jwk };
}

test("admin page stays inaccessible with flag off, absent D1 or absent Access token", async () => {
  for (const env of [
    environment("false"),
    environment(undefined),
    { ...environment(), RN_CATALOG_DB: undefined },
  ]) {
    const run = context(env);
    const result = await onRequest(run.context);
    assert.equal(result.status, 503);
    assert.equal(run.calls(), 0);
    assert.equal(result.headers.get("cache-control"), "no-store, max-age=0");
  }
  const unauthorized = context(environment());
  const response = await onRequest(unauthorized.context);
  assert.equal(response.status, 401);
  assert.equal(unauthorized.calls(), 0);
});

test("orders token and forged email header do not bypass JWT verification", async () => {
  const run = context(environment());
  run.context.request.headers.set("x-admin-order-token", "emergency-token");
  run.context.request.headers.set("cf-access-authenticated-user-email", email);
  const result = await onRequest(run.context);
  assert.equal(result.status, 401);
  assert.equal(run.calls(), 0);
});

test("only valid signed JWT allows underlying admin HTML; response remains uncached", async () => {
  const { token, jwk } = await jwt();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    assert.equal(String(url), "https://" + domain + "/cdn-cgi/access/certs");
    return Response.json({ keys: [jwk] });
  };
  try {
    const run = context(environment(), token);
    const result = await onRequest(run.context);
    assert.equal(result.status, 200);
    assert.equal(run.calls(), 1);
    assert.match(await result.text(), /<main>admin<\/main>/);
    assert.equal(result.headers.get("cache-control"), "no-store, max-age=0");
    assert.equal(result.headers.get("x-content-type-options"), "nosniff");
    assert.equal(result.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");

    const wrongAud = context({ ...environment(), RN_ACCESS_AUD: "wrong-aud" }, token);
    assert.equal((await onRequest(wrongAud.context)).status, 401);
    assert.equal(wrongAud.calls(), 0);
  } finally { globalThis.fetch = originalFetch; }
});

test("unsupported methods and downstream faults fail closed", async () => {
  const post = context(environment(), "", "POST");
  assert.equal((await onRequest(post.context)).status, 405);
  assert.equal(post.calls(), 0);
  const { token, jwk } = await jwt();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ keys: [jwk] });
  try {
    const broken = context(environment(), token, "GET", () => { throw new Error("mock asset failure"); });
    assert.equal((await onRequest(broken.context)).status, 503);
  } finally { globalThis.fetch = originalFetch; }
});

test("guard is scoped to admin page and does not modify original website APIs", () => {
  assert.match(source, /import \{ verifyCatalogAdminAccess \} from "\.\.\/api\/admin-products\.js"/);
  assert.match(source, /RN_CATALOG_ADMIN_ENABLED !== "true"/);
  assert.match(source, /!actor\) return deny\(401\)/);
  assert.match(originalPage, /id="product-fields" disabled/);
  assert.match(originalPreviewMiddleware, /target\.pathname !== "\/api\/admin-products"/);
  assert.doesNotMatch(source, /\/api\/create-checkout-session|\/api\/stripe-webhook|\/api\/upload-artwork/);
});
