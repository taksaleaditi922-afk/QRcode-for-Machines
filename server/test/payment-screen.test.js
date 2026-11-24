import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import Module,{createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const require=createRequire(import.meta.url),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const result=await build({entryPoints:[fileURLToPath(new URL('../../client/src/PaymentHistory.jsx',import.meta.url))],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['react','react-dom','lucide-react','@mui/material'],define:{'import.meta.env':'{}'},logLevel:'silent'});
const filename=resolve(dirname(fileURLToPath(import.meta.url)),'../../client/src/payment-screen-test.cjs'),compiled=new Module(filename);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(dirname(filename));compiled._compile(result.outputFiles[0].text,filename);
const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
test('customer unpaid follow-up remains distinct from receipt approval',()=>{
 const html=render(compiled.exports.PendingPaymentFollowup,{sale:{_id:'sale',totalAmount:100000,netPaid:20000,approvalPending:30000,customerPending:50000,pendingPayment:{reason:'Customer promised Friday',expectedDate:'2026-12-01'}},onRefresh(){}});
 for(const text of ['Customer balance due','Awaiting admin approval','Customer payment pending','Customer promised Friday','Update follow-up'])assert.ok(html.includes(text),text);
 const settled=render(compiled.exports.PendingPaymentFollowup,{sale:{totalAmount:100000,netPaid:0,approvalPending:100000,customerPending:0}});
 assert.ok(!settled.includes('Customer payment pending'));
});
test('both roles see refund reasons and statuses; admin review controls stay admin-only',()=>{
 const payment={_id:'payment',amount:100000,method:'cash',status:'confirmed',createdAt:'2026-11-18',refunds:[{refundId:'refund',amount:1000,at:'2026-11-18',reason:'Duplicate transaction returned'}],refundRequests:[{requestId:'request',amount:2000,status:'pending',reason:'Order cancelled by customer',requestedAt:'2026-11-18'}],audit:[]};
 for(const admin of [false,true]){
  const html=render(compiled.exports.default,{payments:[payment],admin});
  for(const text of ['Duplicate transaction returned','Order cancelled by customer','Awaiting review','Payment history'])assert.ok(html.includes(text),text);
  assert.equal(html.includes('Record completed refund'),admin);
  assert.equal(html.includes('Request refund'),!admin);
 }
});
