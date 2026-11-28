import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
function worker(response=new Response('static',{headers:{'Content-Type':'text/javascript'}})){
 const handlers={},stored=[],pending=[];let fetches=0;
 const cache={put:async(key)=>stored.push(key)};
 const context={self:{location:{origin:'https://app.example.com'},addEventListener:(name,handler)=>handlers[name]=handler},URL,Response,caches:{open:async()=>cache,match:async()=>undefined},fetch:async()=>{fetches++;return response;}};
 vm.runInNewContext(readFileSync(new URL('../../client/public/sw.js',import.meta.url),'utf8'),context);
 function send(path,mode='cors'){let result;handlers.fetch({request:{method:'GET',url:new URL(path,'https://app.example.com').href,mode},respondWith:value=>{result=value;},waitUntil:value=>pending.push(value)});return result;}
 return {send,stored,pending,fetches:()=>fetches};
}
test('service worker leaves APIs, uploaded evidence and external origins out of its cache',()=>{
 const sw=worker();
 for(const [path,mode] of [['/api/sales','cors'],['/api/sales','navigate'],['/uploads/photo.jpg','navigate'],['/api/finance/receipts/file','cors'],['https://external.example/file.js','cors']])assert.equal(sw.send(path,mode),undefined,path);
 assert.equal(sw.fetches(),0);assert.equal(sw.stored.length,0);
});
test('service worker caches successful app assets but never failed responses',async()=>{
 const sw=worker();assert.equal((await sw.send('/assets/app-hash.js')).status,200);await Promise.all(sw.pending);assert.equal(sw.stored.length,1);
 const failed=worker(new Response('Not found',{status:404}));assert.equal((await failed.send('/assets/missing.js')).status,404);await Promise.all(failed.pending);assert.equal(failed.stored.length,0);
 const html=worker(new Response('<html/>',{headers:{'Content-Type':'text/html'}}));await html.send('/hr/payroll','navigate');await Promise.all(html.pending);assert.deepEqual(html.stored,['/index.html']);
});
