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
