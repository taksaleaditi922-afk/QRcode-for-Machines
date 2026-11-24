import test from 'node:test';
import assert from 'node:assert/strict';
import { customerEditPayload, updateCustomerContact } from '../../client/src/customer-edit.js';
test('sales edits send only editable fields, version and optional complete location', () => {
  const customer = { _id: 'test', version: 8, recordType: 'registered', name: ' Workshop ', mobile: '9000000001', address: ' Address ', email: '', ownerName: null, geoLocation: { coordinates: [72, 19] }, location: {}, grade: 'C', creditLimit: 999 };
  const result = customerEditPayload(customer, 'sales');
  assert.equal(result.name, 'Workshop'); assert.equal(result.address, 'Address'); assert.equal(result.version, 8);
  for (const field of ['_id', 'recordType', 'ownerName', 'location', 'geoLocation', 'grade', 'creditLimit']) assert.equal(field in result, false);
  assert.deepEqual(customerEditPayload({ ...customer, location: { latitude: 0, longitude: 0 } }, 'sales').location, { latitude: 0, longitude: 0 });
});
test('partial location is actionable and admin CRM credit remains supported', () => {
  assert.throws(() => customerEditPayload({ location: { latitude: 19 } }, 'sales'), /both valid/);
  const crm = { recordType: 'crm', grade: 'C', creditDays: 30, creditLimit: 1000 };
  assert.equal(customerEditPayload(crm, 'sales').creditLimit, undefined);
  assert.equal(customerEditPayload(crm, 'admin').creditLimit, 1000);
});

test('same-as-owner copies both fields, keeps them synced and allows separate manager after unticking', () => {
  const original = { ownerName: 'Owner One', ownerMobile: '9000000091', managerName: 'Manager', managerMobile: '9000000092' };
  let updated = updateCustomerContact(original, 'managerSameAsOwner', true);
  assert.equal(updated.managerName, original.ownerName); assert.equal(updated.managerMobile, original.ownerMobile);
  updated = updateCustomerContact(updated, 'ownerName', 'Owner Two');
  updated = updateCustomerContact(updated, 'ownerMobile', '9000000093');
  assert.equal(updated.managerName, 'Owner Two'); assert.equal(updated.managerMobile, '9000000093');
  const payload = customerEditPayload(updated, 'sales'); assert.equal(payload.ownerMobile, '9000000093'); assert.equal(payload.managerSameAsOwner, true); assert.equal(payload.managerMobile, '9000000093');
  updated = updateCustomerContact(updated, 'managerSameAsOwner', false);
  updated = updateCustomerContact(updated, 'managerName', 'Separate manager');
  assert.equal(updated.ownerName, 'Owner Two'); assert.equal(updated.managerName, 'Separate manager');
  assert.equal(original.managerName, 'Manager');
});
