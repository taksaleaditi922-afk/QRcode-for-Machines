import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, transitions } from '../src/sales-domain.js';
import { encrypt, decrypt } from '../src/sales-privacy.js';
import { SalesCustomer, Quotation } from '../src/sales-models.js';
test('money rounds discount before tax using integer paise', () => {
  const result = calculate([{ quantity: 3, unitPrice: 99.99, tax: 18, discount: 10 }]);
  assert.equal(result.subtotal, 29997); assert.equal(result.discount, 3000); assert.equal(result.tax, 4859); assert.equal(result.total, 31856);
});
test('rejects negative, fractional, missing and nonfinite cart values', () => {
  for (const patch of [{ quantity: 0 }, { quantity: 1.5 }, { discount: 101 }, { tax: -1 }, { unitPrice: Infinity }, { discount: undefined }]) assert.throws(() => calculate([{ quantity: 1, unitPrice: 100, tax: 18, discount: 0, ...patch }]));
  assert.throws(() => calculate([]));
});
test('accepted quotes convert but rejected and converted quotes are terminal', () => {
  assert.ok(transitions.Accepted.includes('Converted to Order')); assert.deepEqual(transitions.Rejected, []); assert.deepEqual(transitions['Converted to Order'], []);
});
test('PII encryption uses unique nonces and detects tampering', () => {
  const first = encrypt('9000000000'); assert.notEqual(first, encrypt('9000000000')); assert.equal(decrypt(first), '9000000000');
  const parts = first.split(':'); parts[2] = '00'.repeat(16); assert.throws(() => decrypt(parts.join(':')));
});
test('CRM and quote snapshots serialize decrypted but store encrypted', () => {
  const c = new SalesCustomer({ name: 'Test Customer', mobile: '9000000000', address: 'Workshop road', source: 'Phone' });
  assert.equal(c.toJSON().name, 'Test Customer'); assert.ok(c.get('name', null, { getters: false }).startsWith('enc1:'));
  const q = new Quotation({ customerSnapshot: c.toObject(), clientId: 'test' });
  assert.equal(q.toJSON().customerSnapshot.name, 'Test Customer'); assert.ok(q.get('customerSnapshot', null, { getters: false }).startsWith('enc1:'));
});
