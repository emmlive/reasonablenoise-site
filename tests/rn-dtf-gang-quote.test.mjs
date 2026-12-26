import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const path = name => new URL('../' + name, import.meta.url);
const helpers = async () => import('../src/utils/dtf-transfer-quote.js');
const form = (values = {}) => new URLSearchParams({ requestType: 'gang-sheet', transferWidth: '22', transferHeight: '36', quantity: '3', fulfillment: 'Shipping', notes: 'Three logos', garmentColor: 'Black', printPlacement: 'left-chest', ...values });
test('completed gang sheet has its own quote subject, sheet dimensions and quantity without garment details', async () => {
  const { buildTransferQuote } = await helpers();
  const result = buildTransferQuote(form(), 'sheet.png');
  assert.equal(result.contactType, 'DTF gang sheet quote');
  assert.match(result.message, /22 x 36 inches/);
  assert.match(result.message, /Quantity: 3 sheets/);
  assert.match(result.message, /Artwork: sheet.png/);
  assert.match(result.message, /Shipping/);
  assert.doesNotMatch(result.message, /Left chest|Black shirt|garment color/i);
});
test('individual transfers keep the garment reference and distinct subject', async () => {
  const { buildTransferQuote } = await helpers();
  const result = buildTransferQuote(form({ requestType: 'transfer', transferWidth: '10.5', transferHeight: '11', quantity: '1' }));
  assert.equal(result.contactType, 'DTF transfer quote');
  assert.match(result.message, /10.5 x 11 inches/);
  assert.match(result.message, /Quantity: 1 transfer\b/);
  assert.match(result.message, /Left chest/);
  assert.match(result.message, /Black/);
});
test('invalid or incomplete sheet dimensions and counts never produce quote payloads', async () => {
  const { buildTransferQuote } = await helpers();
  for (const changes of [{transferWidth:''},{transferWidth:'0'},{transferHeight:'101'},{quantity:'1.5'},{quantity:'10001'},{requestType:'unknown'}]) assert.throws(() => buildTransferQuote(form(changes)));
});
test('only the two production hostnames can submit real quotes', async () => {
  const { isTransferSubmissionHost } = await helpers();
  for (const hostname of ['reasonablenoise.com','www.reasonablenoise.com']) assert.equal(isTransferSubmissionHost(hostname), true);
  for (const hostname of ['localhost','reasonablenoise-catalog-isolated.pages.dev','feature.reasonablenoise.pages.dev','reasonablenoise.com.example.test']) assert.equal(isTransferSubmissionHost(hostname), false);
});
test('home and DTF pages expose the dedicated customer route', () => {
  for (const file of ['src/pages/index.astro','src/pages/dtf-shirts.astro']) assert.match(readFileSync(path(file),'utf8'), /href="\/dtf-transfers\/"/);
  assert.ok(existsSync(path('src/pages/dtf-transfers.astro')));
});


test('all customer-facing primary headers provide direct and responsive store navigation', () => {
  const pages = ['index','usdot-stickers','dtf-transfers','dtf-shirts','shop','contact','faq','upload-design','holiday-shirts'];
  const routes = ['/', '/usdot-stickers', '/dtf-transfers/', '/dtf-shirts/', '/shop/', '/contact', '/faq', '/upload-design'];
  for (const page of pages) {
    const source = readFileSync(path('src/pages/' + page + '.astro'), 'utf8');
    const header = source.match(/<header\b[\s\S]*?<\/header>/)?.[0];
    const nav = header?.match(/<nav\b[\s\S]*?<\/nav>/)?.[0];
    assert.ok(nav, page + ': missing primary navigation');
    assert.match(nav, /aria-label="Primary navigation"/);
    for (const route of routes) assert.ok(nav.includes('href="' + route + '"'), page + ': missing ' + route);
    assert.doesNotMatch(nav.match(/<nav[^>]*>/)[0], /\bhidden\b/, page + ': navigation hidden on small screens');
    assert.match(nav, /href="\/shop\/"[^>]*>Shop<\/a>/);
  }
  const shop = readFileSync(path('src/pages/shop.astro'), 'utf8');
  assert.match(shop, /href="#bag">Bag \(<span id="count">0<\/span>\)/);
  const holiday = readFileSync(path('src/pages/holiday-shirts.astro'), 'utf8');
  assert.match(holiday, /href="#collection">Holiday collection/);
  assert.match(holiday, /href="#cart" class="cart-link"/);
});
