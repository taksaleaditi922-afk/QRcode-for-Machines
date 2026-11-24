import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const require=createRequire(import.meta.url),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{StaticRouter}=require('react-router-dom/server'),{Routes,Route}=require('react-router-dom');
const result=await build({entryPoints:[fileURLToPath(new URL('../../client/src/SalesWorkspace.jsx',import.meta.url))],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['react','react-dom','react-router-dom','lucide-react','@mui/material','@mui/material/*'],loader:{'.css':'empty'},define:{'import.meta.env':'{}'},logLevel:'silent'});
const filename=resolve(dirname(fileURLToPath(import.meta.url)),'../../client/src/quotation-screen-test.cjs'),compiled=new Module(filename);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(dirname(filename));compiled._compile(result.outputFiles[0].text,filename);
test('admin and sales destinations render the quotation composer and PDF preview rather than the overview',(t)=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null,setItem(){}}});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;});
  for(const [role,path,route,fieldMode] of [['admin','/admin/sales/quotations','/admin/sales/*',false],['sales','/sales/quotations','/sales/quotations/*',true]]){
    const html=renderToStaticMarkup(React.createElement(StaticRouter,{location:path},React.createElement(Routes,null,React.createElement(Route,{path:route,element:React.createElement(compiled.exports.default,{user:{id:'fixture',name:'Test',role},token:'test-token',fieldMode})}))));
    for(const text of ['Create a quotation','Preview PDF','Place of supply','Terms and conditions','Estimate'])assert.ok(html.includes(text),role+': '+text);
    assert.ok(!html.includes('Import machine mappings'));
  }
});
