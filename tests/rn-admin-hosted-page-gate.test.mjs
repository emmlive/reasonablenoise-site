import test from "node:test";
import assert from "node:assert/strict";
import {
  validateAdminPageProbe,
  classifyAdminPageResponse,
  probeAdminPage,
  isVerifiedAdminPageGate,
} from "../scripts/rn-admin-hosted-page-gate.mjs";

const cfg = {
  RN_TARGET_ENVIRONMENT: "preview",
  RN_HOSTED_PROBE_APPROVED: "read-only",
  RN_CATALOG_ADMIN_ENABLED: "false",
  RN_PREVIEW_HOST: "reasonablenoise-catalog-isolated.pages.dev",
  RN_ACCESS_TEAM_DOMAIN: "rn-test.cloudflareaccess.com",
};
const reply = (status, location) => new Response(null, {
  status, headers: location ? { location } : {},
});

test("only isolated RN Pages canonical or single-label preview hosts can be probed", async () => {
  assert.equal(validateAdminPageProbe(cfg), true);
  assert.equal(validateAdminPageProbe({...cfg, RN_PREVIEW_HOST: "a1b2c3.reasonablenoise-catalog-isolated.pages.dev"}), true);
  let requests = 0;
  const fetcher = async () => { requests++; return reply(200); };
  for (const host of [
    "reasonablenoise.com", "www.reasonablenoise.com",
    "reasonablenoise-site.pages.dev", "evil.pages.dev",
    "other-reasonablenoise-catalog-isolated.pages.dev",
    "reasonablenoise-catalog-isolated.pages.dev.evil.test",
    "nested.branch.reasonablenoise-catalog-isolated.pages.dev",
    "localhost", "127.0.0.1",
  ]) {
    const result = await probeAdminPage({...cfg, RN_PREVIEW_HOST:host},fetcher);
    assert.equal(result.status,"BLOCKED_TARGET",host);
  }
  for (const entry of [
    {...cfg, RN_TARGET_ENVIRONMENT:"production"},
    {...cfg, RN_HOSTED_PROBE_APPROVED:""},
    {...cfg, RN_CATALOG_ADMIN_ENABLED:"true"},
  ]) assert.equal((await probeAdminPage(entry,fetcher)).status,"BLOCKED_TARGET");
  assert.equal(requests,0);
});

test("read-only probe requests only admin page GET without following redirects or credentials", async () => {
  const calls = [];
  const result = await probeAdminPage(cfg, async (url,init) => {
    calls.push({url,init});
    return reply(302,"https://rn-test.cloudflareaccess.com/cdn-cgi/access/login?foo=bar");
  });
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,"https://reasonablenoise-catalog-isolated.pages.dev/admin-catalog/");
  assert.equal(calls[0].init.method,"GET");
  assert.equal(calls[0].init.redirect,"manual");
  assert.equal(calls[0].init.cache,"no-store");
  assert.equal(calls[0].init.headers,undefined);
  assert.equal(calls[0].init.body,undefined);
  assert.equal(result.status,"EDGE_ACCESS_REDIRECT_OBSERVED");
  assert.equal(result.edge_access_proven,true);
  assert.equal(result.hosted_identity_verified,false);
  assert.equal(result.hosted_d1_binding_verified,false);
  assert.equal(result.production_release_approved,false);
});

test("200/204 and redirects to untrusted domains fail closed", async () => {
  for (const status of [200,204]) {
    const result=await probeAdminPage(cfg,async()=>reply(status));
    assert.equal(result.status,"BLOCKED_PAGE_NOT_DENIED");
  }
  for (const target of [
    "https://another.cloudflareaccess.com/cdn-cgi/access/login",
    "https://attacker.example/cdn-cgi/access/login",
    "https://reasonablenoise.com/",
    "/account",
  ]) {
    const result=classifyAdminPageResponse(reply(302,target),cfg.RN_ACCESS_TEAM_DOMAIN);
    assert.equal(result.status,"BLOCKED_UNTRUSTED_REDIRECT",target);
  }
});

test("401,403 and 503 are denials, not proof of edge Access or hosted identity", async () => {
  for (const status of [401,403,503]) {
    const result = await probeAdminPage(cfg,async()=>reply(status));
    assert.equal(result.status,"DENIED_UNATTRIBUTED");
    assert.equal(result.edge_access_proven,false);
    assert.equal(result.hosted_identity_verified,false);
    assert.equal(result.production_release_approved,false);
  }
});

test("network errors are never mistaken for hosted security success",async () => {
  const result=await probeAdminPage(cfg,async()=>{throw Error("network unavailable");});
  assert.equal(result.status,"NETWORK_ERROR");
  assert.equal(result.edge_access_proven,false);
  assert.equal(result.requests_sent,1);
});

test("hosted security gate fails closed on unattributed denial and redirects", async () => {
  for (const status of [401, 403, 503, 200, 204, 404]) {
    const result = await probeAdminPage(cfg, async () => reply(status));
    assert.equal(isVerifiedAdminPageGate(result), false, String(status));
  }
  for (const location of [
    "https://attacker.example/cdn-cgi/access/login",
    "https://another.cloudflareaccess.com/cdn-cgi/access/login",
    "/cdn-cgi/access/login",
  ]) {
    const result = await probeAdminPage(cfg, async () => reply(302, location));
    assert.equal(isVerifiedAdminPageGate(result), false, location);
  }
  const verified = await probeAdminPage(cfg, async () =>
    reply(302, "https://rn-test.cloudflareaccess.com/cdn-cgi/access/login"));
  assert.equal(isVerifiedAdminPageGate(verified), true);
  assert.equal(isVerifiedAdminPageGate({...verified, requests_sent:0}), false);
  assert.equal(isVerifiedAdminPageGate({...verified, edge_access_proven:false}), false);
  assert.equal(isVerifiedAdminPageGate({status:"EDGE_ACCESS_REDIRECT_OBSERVED"}), false);
});

test("same-team Access non-login redirects fail the admin login gate", async () => {
  for (const path of [
    "/cdn-cgi/access/logout",
    "/cdn-cgi/access/callback",
    "/cdn-cgi/access/login-impersonator",
    "/cdn-cgi/access/",
  ]) {
    const result = await probeAdminPage(cfg, async () =>
      reply(302, "https://rn-test.cloudflareaccess.com" + path));
    assert.equal(result.status, "BLOCKED_UNTRUSTED_REDIRECT", path);
    assert.equal(isVerifiedAdminPageGate(result), false, path);
  }
  for (const path of ["/cdn-cgi/access/login", "/cdn-cgi/access/login/abc"]) {
    const result = await probeAdminPage(cfg, async () =>
      reply(302, "https://rn-test.cloudflareaccess.com" + path));
    assert.equal(isVerifiedAdminPageGate(result), true, path);
  }
});
