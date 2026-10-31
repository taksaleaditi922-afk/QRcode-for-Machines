import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const result = await build({ entryPoints: [fileURLToPath(new URL('../../client/src/qr/offline-queue.js', import.meta.url))], bundle: true, platform: 'node', format: 'cjs', write: false, define: { 'import.meta.env': '{}' }, logLevel: 'silent' });
const filename = resolve(dirname(fileURLToPath(import.meta.url)), '../../client/src/qr/queue-test.cjs'); const compiled = new Module(filename); compiled.filename = filename; compiled.paths = Module._nodeModulePaths(dirname(filename)); compiled._compile(result.outputFiles[0].text, filename);
const { parseQR, queueLink, readQueue, discardLink, syncLinks } = compiled.exports;
const code = 'QR-' + 'A'.repeat(24);
test('QR scanner accepts a code or URL without navigating to untrusted URLs', () => {
  assert.equal(parseQR('  ' + code.toLowerCase() + '  '), code); assert.equal(parseQR('https://example.invalid/q/' + code), code);
  assert.throws(() => parseQR('https://example.invalid/customer/private')); assert.throws(() => parseQR('javascript:alert(1)')); assert.throws(() => parseQR('QR-1'));
});
test('offline queue isolates engineers, retains conflicts and reuses UUID during safe replay', async () => {
  const storage = new Map(); const originalFetch = globalThis.fetch; const originalWindow = globalThis.window; const originalStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: k => storage.get(k) || null, setItem: (k,v) => storage.set(k,v) }; globalThis.window = new EventTarget();
  try {
    const action = { code, requestId: 'ba48b9b2-913d-4c8b-8341-576422ba48e5', customerType: 'crm', customerId: 'a'.repeat(24), gps: { latitude: 18.52, longitude: 73.85, accuracy: 10, capturedAt: new Date().toISOString() } };
    queueLink('one',action); assert.equal(readQueue('two').length,0); assert.throws(()=>queueLink('one',action));
    const requests=[];
    globalThis.fetch=async(_url,options)=>{ requests.push(JSON.parse(options.body)); return { ok:false, status:409, headers:{get:()=> 'application/json'}, json:async()=>({message:'QR already assigned'}) }; };
    await syncLinks('one','test-token');assert.equal(readQueue('one').length,1);assert.equal(readQueue('one')[0].error,'QR already assigned');assert.equal(requests[0].requestId,action.requestId);
    globalThis.fetch=async(_url,options)=>{requests.push(JSON.parse(options.body));return {ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>({status:'assigned',replayed:true})};};
    await syncLinks('one','test-token');assert.equal(readQueue('one').length,0);assert.equal(requests[1].requestId,requests[0].requestId);assert.deepEqual(requests[1].gps,action.gps);
    queueLink('two',action);discardLink('one',action.requestId);assert.equal(readQueue('two').length,1);discardLink('two',action.requestId);assert.equal(readQueue('two').length,0);
  } finally {globalThis.fetch=originalFetch;globalThis.window=originalWindow;globalThis.localStorage=originalStorage;}
});
