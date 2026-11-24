import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import Module from 'node:module';
import {fileURLToPath} from 'node:url';
const result=await build({entryPoints:[fileURLToPath(new URL('../../client/src/api.js',import.meta.url))],bundle:true,platform:'node',format:'cjs',write:false,define:{'import.meta.env':'{}'},logLevel:'silent'});
const compiled=new Module('api-errors-test.cjs');compiled._compile(result.outputFiles[0].text,'api-errors-test.cjs');
test('API restart errors are actionable and server validation messages stay intact',async(t)=>{
 const previousFetch=globalThis.fetch,previousStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
 t.after(()=>{globalThis.fetch=previousFetch;if(previousStorage)Object.defineProperty(globalThis,'localStorage',previousStorage);else delete globalThis.localStorage;});
 globalThis.fetch=async()=>new Response('',{status:502});
 await assert.rejects(compiled.exports.request('/sales/quotations',{method:'POST',body:'{}'}),error=>error.status===502&&error.message.includes('server is temporarily unavailable'));
 globalThis.fetch=async()=>new Response(JSON.stringify({message:'Insufficient stock. Review the product master.'}),{status:422,headers:{'Content-Type':'application/json'}});
 await assert.rejects(compiled.exports.request('/sales/quotations'),/Insufficient stock/);
});
