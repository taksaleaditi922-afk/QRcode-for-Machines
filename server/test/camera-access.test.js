import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraAccessHelp } from '../../client/src/camera-access.js';

test('LAN camera help preserves installation path and port on localhost', () => {
  for (const host of ['192.168.0.181', '10.0.0.2', '172.16.0.2']) {
    assert.equal(cameraAccessHelp({ href: `http://${host}:5173/m/CURRENT/engineer?step=details#selfie` }, false).localUrl, 'http://localhost:5173/m/CURRENT/engineer?step=details#selfie');
  }
});

test('camera help does not redirect secure or public sites to localhost', () => {
  assert.equal(cameraAccessHelp({ href: 'https://app.example.com/m/CURRENT/engineer' }, true), null);
  assert.equal(cameraAccessHelp({ href: 'http://app.example.com' }, false), null);
  assert.equal(cameraAccessHelp({ href: 'http://172.32.0.1' }, false), null);
  assert.equal(cameraAccessHelp({ href: 'invalid' }, false), null);
});
