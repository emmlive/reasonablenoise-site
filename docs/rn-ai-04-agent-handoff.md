# RN-AI-04 — Custom apparel discovery and customer-reviewed quote handoff

Public GET/HEAD `/api/ai-apparel-services` describes the three existing quote-only services, their precise contact links, bounded optional preferences, artwork limits, fulfillment and payment constraints. The AI design landing page advertises the JSON representation, and `/llms.txt` links it. This is website discovery metadata, not enrollment in an AI shopping platform, an MCP server, or an autonomous order/checkout API.

Example (no submission):
https://reasonablenoise.com/contact?topic=dtf&garment=hoodie&source=ai-agent&quantity=2&color=black&placement=front&size=L&fulfillment=shipping

Allowed fields are enumerated in the manifest; quantity is an optional integer from 1 to 9999 for prefill only, not a business order limit. Duplicate or invalid values are ignored; invalid garment/topic/source combinations do not activate the agent prefill. Personal details, arbitrary messages, third-party artwork links and payments are not accepted as handoff parameters. Fields are editable and the existing secure local-file upload/security verification and customer submission remain mandatory for sending a request. No quote is created by opening a link.

No database, credential, payment, checkout, inventory, merchant activation, or tax changes. The existing merchandise feed remains draft-only; DBA/legal work is deferred.

Acceptance: targeted handoff/AI design suite, DTF and storefront regression, hosted build, preview discovery and all three customer handoff links, production deployment and verification. The historical brand-voice homepage layout test expects superseded navigation CSS on unchanged main; it is outside this milestone and remains documented, not modified.
