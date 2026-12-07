import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createRequestId } from '../../client/src/request-id.js';
import { build } from 'esbuild';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
const entry = fileURLToPath(new URL('../../client/src/ServiceTicketForm.jsx', import.meta.url));
const result = await build({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['react','react-dom'],loader:{'.css':'empty'},define:{'import.meta.env':'{}'},logLevel:'silent'});
const filename = resolve(dirname(entry),'service-form-render-test.cjs');
const compiled = new Module(filename); compiled.filename=filename; compiled.paths=Module._nodeModulePaths(dirname(filename)); compiled._compile(result.outputFiles[0].text,filename);
test('request IDs remain unique UUIDs when LAN HTTP does not expose randomUUID',()=>{
 const cryptoApi = { getRandomValues: bytes => webcrypto.getRandomValues(bytes) };
 const ids = Array.from({length:100},()=>createRequestId(cryptoApi));
 assert.equal(new Set(ids).size,100);
 for(const id of ids) assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.equal(createRequestId({randomUUID:()=> 'native-id'}),'native-id');
});
test('service request form renders on HTTP without randomUUID',()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto');
 try {
  Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues:bytes=>webcrypto.getRandomValues(bytes)}});
  const html=renderToStaticMarkup(React.createElement(compiled.exports.default,{machine:{_id:'machine'},uploadToken:'fixture',onSubmit:()=>{},onBack:()=>{}}));
  assert.ok(html.includes('How can we help?'));assert.ok(html.includes('Submit service request'));
 } finally {if(descriptor)Object.defineProperty(globalThis,'crypto',descriptor);else delete globalThis.crypto;}
});
