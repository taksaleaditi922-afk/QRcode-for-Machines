import test from 'node:test';
import assert from 'node:assert/strict';
import { hasInstallationLocation, installationCustomerLocation } from '../../client/src/installation-form.js';

test('installation uses saved customer address and GPS without requiring recapture', () => {
  const customer = { address: 'Workshop road', state: 'Maharashtra', district: 'Thane', city: 'Thane', pinCode: '400615', location: { latitude: 19.27, longitude: 72.96 } };
  const fields = installationCustomerLocation(customer, { latitude: '', longitude: '', state: '' });
  assert.equal(hasInstallationLocation(fields), true);
  assert.deepEqual(fields, { siteAddress: 'Workshop road', state: 'Maharashtra', district: 'Thane', city: 'Thane', pinCode: '400615', latitude: 19.27, longitude: 72.96 });
  const edited = installationCustomerLocation(customer, { siteAddress: 'Updated site', latitude: 0, longitude: 0, city: 'Updated city' });
  assert.equal(edited.siteAddress, 'Updated site'); assert.equal(edited.latitude, 0); assert.equal(edited.longitude, 0); assert.equal(edited.city, 'Updated city');
  assert.equal(customer.location.latitude, 19.27);
  assert.equal(hasInstallationLocation(installationCustomerLocation({ address: 'No GPS yet' })), false);
});

test('installation automatically needs GPS when either coordinate is empty or invalid, while zero is valid', () => {
  for (const values of [{}, { latitude: '', longitude: '' }, { latitude: null, longitude: null }, { latitude: NaN, longitude: NaN }, { latitude: 19, longitude: '' }, { latitude: 91, longitude: 73 }, { latitude: 19, longitude: 181 }]) assert.equal(hasInstallationLocation(values), false);
  assert.equal(hasInstallationLocation({ latitude: 0, longitude: 0 }), true);
  assert.equal(hasInstallationLocation({ latitude: '19.2', longitude: '72.9' }), true);
});
