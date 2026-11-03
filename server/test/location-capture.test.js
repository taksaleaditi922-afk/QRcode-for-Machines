import test from 'node:test';
import assert from 'node:assert/strict';
import { captureLocation } from '../../client/src/location.js';
test('GPS capture validates secure context, unsupported browser and permission denial', async () => {
  await assert.rejects(captureLocation({ secureContext: false }), /HTTPS/);
  await assert.rejects(captureLocation({ secureContext: true, geolocation: null }), /does not provide/);
  let calls = 0;
  await assert.rejects(captureLocation({ secureContext: true, geolocation: { getCurrentPosition(_yes, no) { calls++; no({ code: 1 }); } } }), /permission is blocked/);
  assert.equal(calls, 1);
});
test('GPS retries a high-accuracy timeout using fresh lower-accuracy location', async () => {
  const options = [];
  const result = await captureLocation({ secureContext: true, geolocation: { getCurrentPosition(yes, no, opts) { options.push(opts); options.length === 1 ? no({ code: 3 }) : yes({ coords: { latitude: 19, longitude: 73, accuracy: 80 } }); } } });
  assert.deepEqual(result, { latitude: 19, longitude: 73, accuracy: 80 });
  assert.deepEqual(options.map(o => o.enableHighAccuracy), [true, false]); assert.ok(options.every(o => o.maximumAge === 0));
});
test('GPS failure never invents coordinates', async () => {
  await assert.rejects(captureLocation({ secureContext: true, geolocation: { getCurrentPosition(_yes, no) { no({ code: 2 }); } } }), /could not determine/);
  await assert.rejects(captureLocation({ secureContext: true, geolocation: { getCurrentPosition(yes) { yes({ coords: { latitude: 100, longitude: 73 } }); } } }), /invalid location/);
});
