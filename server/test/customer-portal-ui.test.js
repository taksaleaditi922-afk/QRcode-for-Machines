import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const require=createRequire(import.meta.url), React=require('react'), {renderToStaticMarkup}=require('react-dom/server'),{StaticRouter}=require('react-router-dom/server');
const entry=fileURLToPath(new URL('../../client/src/customer/CustomerPortal.jsx',import.meta.url));
const result=await build({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['react','react-dom','react-router-dom','@mui/material'],loader:{'.css':'empty'},define:{'import.meta.env':'{}'},logLevel:'silent'});
const filename=resolve(dirname(entry),'portal-render-test.cjs'),compiled=new Module(filename);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(dirname(filename));compiled._compile(result.outputFiles[0].text,filename);
const base={mobile:'',setMobile:()=>{},busy:false,onGps:()=>{},onLogin:()=>{},onLogout:()=>{},onService:()=>{}};
const render=props=>renderToStaticMarkup(React.createElement(StaticRouter,{location:'/start'},React.createElement(compiled.exports.default,{...base,...props})));
test('customer portal presents machines, scoped summary, assignment and ticket tracking',()=>{
 const html=render({token:'fixture',account:{customers:[{name:'Workshop'}],machines:[{_id:'machine',productType:'Wheel aligner',serialNumber:'SN-001',model:'M-2026',coverageStatus:'Warranty',invoiceNumber:'INV-42',invoiceDate:'2026-01-15',installationDate:'2026-02-01',warrantyExpiryDate:'2027-02-01',warrantyCalculationComplete:true,warrantyStatus:'Active'}],tickets:[{ticketNumber:'TKT-ONE',issueCategory:'Noise',status:'Assigned',assignedEngineer:{name:'Technician'},createdAt:'2026-12-01'}],ticketSummary:{active:41,resolved:18}}});
 for(const value of ['Workshop','Wheel aligner','SN-001','M-2026','INV-42','Invoice date','Installation date','Request service','Track request','/track/TKT-ONE','Technician','41','18','Sign out'])assert.ok(html.includes(value),value);
 assert.ok(!html.includes('Warranty expiry'));
 assert.ok(!html.includes('Under warranty'));
});
test('login and empty states remain useful without technical GPS warnings or OTP',()=>{
 const html=render({gpsError:'Location requires HTTPS or localhost'});
 for(const value of ['Registered contact number','Continue to my machines','Location sharing is optional','Engineer workspace'])assert.ok(html.includes(value),value);
 assert.ok(!html.includes('Location requires HTTPS'));assert.ok(!html.includes('verification code'));
 const empty=render({token:'fixture',account:{customers:[],machines:[],tickets:[]}});assert.ok(empty.includes('No machines linked yet'));assert.ok(empty.includes('No service requests yet'));
});
