// Read-only, anonymous hosted security probe for the isolated RN catalog admin HTML.
// No tokens, no customer requests, no writes, no production hosts, no redirects followed.
// A denied static page does NOT prove Cloudflare Access/approved OTP/D1 configuration.
import { classifyDenied } from "./rn-catalog-hosted-boundary.mjs";
import { fileURLToPath } from "node:url";

const canonical = "reasonablenoise-catalog-isolated.pages.dev";
const validHost = host => host === canonical ||
  /^[a-z0-9-]+\.reasonablenoise-catalog-isolated\.pages\.dev$/.test(host);

export function validateAdminPageProbe(env = {}) {
  const host = String(env.RN_PREVIEW_HOST || "");
  return env.RN_TARGET_ENVIRONMENT === "preview" &&
    env.RN_HOSTED_PROBE_APPROVED === "read-only" &&
    env.RN_CATALOG_ADMIN_ENABLED === "false" &&
    validHost(host);
}

export function classifyAdminPageResponse(response, teamDomain) {
  const denied = classifyDenied(response, teamDomain);
  // A same-team logout or callback is not proof of an Access login challenge.
  let loginRedirect = false;
  if (denied.edge_access_proven) {
    try {
      const destination = new URL(response.headers.get("location"));
      loginRedirect = destination.pathname === "/cdn-cgi/access/login" ||
        destination.pathname.startsWith("/cdn-cgi/access/login/");
    } catch (_) { /* Fail closed on malformed redirects. */ }
  }
  if (loginRedirect) return { status: "EDGE_ACCESS_REDIRECT_OBSERVED", code: response.status, edge_access_proven: true };
  // Fail-closed HTML middleware responds 503 while the catalog feature is OFF.
  // A generic 503 can also come from an upstream error, so it is not middleware proof.
  if ([401, 403, 503].includes(response.status)) return {
    status: "DENIED_UNATTRIBUTED", code: response.status, edge_access_proven: false,
  };
  if (response.status >= 300 && response.status < 400) return {
    status: "BLOCKED_UNTRUSTED_REDIRECT", code: response.status, edge_access_proven: false,
  };
  return { status: "BLOCKED_PAGE_NOT_DENIED", code: response.status, edge_access_proven: false };
}

export function isVerifiedAdminPageGate(result) {
  return result?.status === "EDGE_ACCESS_REDIRECT_OBSERVED" &&
    result?.edge_access_proven === true && result?.requests_sent === 1;
}

export async function probeAdminPage(env, fetcher = fetch) {
  if (!validateAdminPageProbe(env)) return { status: "BLOCKED_TARGET", requests_sent: 0 };
  try {
    const response = await fetcher(`https://${env.RN_PREVIEW_HOST}/admin-catalog/`, {
      method: "GET", redirect: "manual", cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    return {
      ...classifyAdminPageResponse(response, env.RN_ACCESS_TEAM_DOMAIN),
      requests_sent: 1,
      hosted_identity_verified: false,
      hosted_d1_binding_verified: false,
      production_release_approved: false,
    };
  } catch (_) {
    return {
      status: "NETWORK_ERROR", requests_sent: 1, edge_access_proven: false,
      hosted_identity_verified: false, hosted_d1_binding_verified: false,
      production_release_approved: false,
    };
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const result = await probeAdminPage(process.env);
  // Never disclose hostnames, URLs, tokens, response bodies, or credentials.
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  if (!isVerifiedAdminPageGate(result))
    process.exitCode = 1;
}
