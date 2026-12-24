const placements = { 'left-chest': 'Left chest', 'full-front': 'Full front', 'full-back': 'Full back', sleeve: 'Sleeve', custom: 'Custom' };
export function isTransferSubmissionHost(hostname) {
  return hostname === 'reasonablenoise.com' || hostname === 'www.reasonablenoise.com';
}
export function buildTransferQuote(data, filename = '') {
  const type = data.get('requestType');
  if (type !== 'gang-sheet' && type !== 'transfer') throw new Error('Choose a print type.');
  const gang = type === 'gang-sheet';
  const width = Number(data.get('transferWidth'));
  const height = Number(data.get('transferHeight'));
  const qty = Number(data.get('quantity'));
  if (!(width >= .5 && width <= 100 && height >= .5 && height <= 100 && Number.isInteger(qty) && qty >= 1 && qty <= 10000)) throw new Error('Enter valid dimensions and a positive whole-number quantity.');
  const unit = gang ? 'sheet' : 'transfer';
  const contactType = gang ? 'DTF gang sheet quote' : 'DTF transfer quote';
  const message = [
    gang ? 'DTF GANG SHEET QUOTE — completed layout, transfer film only' : 'DTF TRANSFER QUOTE — ready-to-press transfer only (no shirt)',
    `Size: ${width} x ${height} inches`,
    `Quantity: ${qty} ${unit}${qty === 1 ? '' : 's'}`,
    `Fulfillment: ${data.get('fulfillment') || 'Not sure yet'}`,
    ...(!gang ? [`Print placement reference: ${placements[data.get('printPlacement')] || 'Full front'}`, `Garment color reference (no shirt included): ${data.get('garmentColor') || 'White'}`] : []),
    `Artwork: ${String(filename).slice(0, 120) || 'Not attached'}`,
    `Notes: ${String(data.get('notes') || 'None').slice(0, 450)}`,
    'Pricing: Pending review; no payment authorized',
  ].join('\n');
  return { contactType, message };
}
