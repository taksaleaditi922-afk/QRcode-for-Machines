import test from 'node:test';
import assert from 'node:assert/strict';
import { quotationPayload } from '../../client/src/quotation-draft.js';
const now = Date.parse('2026-11-03T12:00:00Z');
const customer = { _id: 'registered-customer', recordType: 'registered' };
const draft = { clientId: 'retry-same-request', validUntil: '2026-11-03', items: [{ name: 'Aligner', quantity: 1, discount: 0 }] };
test('quotation save keeps request identity and registered customer, accepts today in IST', () => {
  const payload = quotationPayload(draft, customer, now);
  assert.equal(payload.clientId, draft.clientId); assert.equal(payload.customerType, 'registered');
  assert.equal(payload.customer, customer._id); assert.equal(payload.validUntil, '2026-11-03T18:29:59.000Z');
  assert.equal(payload.terms, ''); assert.equal(draft.validUntil, '2026-11-03');
});
test('quotation save gives actionable errors for stale drafts and invalid items', () => {
  for (const date of ['', '2026-02-30', '2026-99-99', '2026-11-02']) assert.throws(() => quotationPayload({ ...draft, validUntil: date }, customer, now), /date/i);
  assert.throws(() => quotationPayload(draft, null, now), /customer/i);
  assert.throws(() => quotationPayload({ ...draft, items: [] }, customer, now), /product/i);
  assert.throws(() => quotationPayload({ ...draft, items: [{ quantity: 0, discount: 0 }] }, customer, now), /quantity/i);
  assert.throws(() => quotationPayload({ ...draft, items: [{ quantity: 1, discount: 101 }] }, customer, now), /discount/i);
});
