import test from 'node:test';
import assert from 'node:assert/strict';
import { hasInstallationLocation } from '../../client/src/installation-form.js';

test('installation automatically needs GPS when either coordinate is empty or invalid, while zero is valid', () => {
  for (const values of [{}, { latitude: '', longitude: '' }, { latitude: null, longitude: null }, { latitude: NaN, longitude: NaN }, { latitude: 19, longitude: '' }, { latitude: 91, longitude: 73 }, { latitude: 19, longitude: 181 }]) assert.equal(hasInstallationLocation(values), false);
  assert.equal(hasInstallationLocation({ latitude: 0, longitude: 0 }), true);
  assert.equal(hasInstallationLocation({ latitude: '19.2', longitude: '72.9' }), true);
});
