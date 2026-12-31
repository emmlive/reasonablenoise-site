import { buildAiApparelServices } from "../../src/utils/ai-apparel-handoff.js";
const headers = {
  "content-type":"application/json; charset=utf-8",
  "cache-control":"public, max-age=300",
  "x-content-type-options":"nosniff",
};
export function onRequest({ request }) {
  if (!["GET","HEAD"].includes(request.method)) {
    return new Response(JSON.stringify({error:"Method not allowed"}), {status:405, headers:{...headers, "cache-control":"no-store", allow:"GET, HEAD"}});
  }
  return new Response(request.method==="HEAD"?null:JSON.stringify(buildAiApparelServices()), {headers});
}
