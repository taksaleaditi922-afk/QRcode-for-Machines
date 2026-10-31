import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, extname } from 'node:path';
import { spawn } from 'node:child_process';
const root = resolve('client/dist'); const output = resolve('.logs/mobile-audit'); await mkdir(output, { recursive: true });
const customer = { _id: 'customer-one', recordType: 'crm', name: 'Aditi Workshop and Automotive Service Centre', mobile: '9665483543', address: 'Industrial Estate, Akola, Maharashtra', source: 'Visit', grade: 'B', creditDays: 0, creditLimit: 0, version: 1 };
const emptyAccount = { claims: [], advances: [], revenues: [], receipts: [], events: [], version: 0 };
const fixture = (path, role) => {
  const scanData = { code: 'QR-' + 'A'.repeat(24), status: 'assigned', customer, products: [{ _id: 'machine-one', machineCode: 'SCANTEST', productType: 'Hydraulic lift', model: 'HL4', serialNumber: 'S1' }], installations: [], serviceHistory: [], orders: [], payment: { status: 'not_tracked', recordedInvoices: [] } };
  if (path.startsWith('/api/customer-qr/') && path.endsWith('/scan') || path.startsWith('/api/scan/') && path.endsWith('/me')) return scanData;
  if (path === '/api/scan/otp') return { developmentCode: '123456', message: 'Code sent' };
  if (path === '/api/scan/verify') return { token: 'customer-test', role: 'machine-customer' };
  if (path.startsWith('/api/machines/lookup/')) return { machine: { _id: 'machine-one', machineCode: 'SCANTEST', status: 'registered', productType: 'Lift', serialNumber: 'S1' }, customer, installation: null };
  if (path === '/api/customers/nearby') return { items: [{ ...customer, geoLocation: { type: 'Point', coordinates: [73,19] }, distanceMeters: 1250 }], missingLocation: 2, limited: false };
  if (path === '/api/field/session') return { user: { id: role + '-one', role, name: role === 'engineer' ? 'Aarav Engineer' : 'Gopal Salesperson' } };
  if (path === '/api/field/customers') return { items: [customer] };
  if (path === '/api/field/quotations') return { items: [{ _id: 'quote-one', number: 'VR1-LONG-QUOTATION-0001', status: 'Sent', customerSnapshot: customer, createdAt: '2026-10-31T10:00:00Z', validUntil: '2026-12-31', items: [{ name: 'Hydraulic workshop lift with extended specification', make: 'VR Mobility', model: 'HL-4000-EXTENDED', quantity: 1, unitPrice: 145000, discount: 0, tax: 18, total: 17110000 }], totals: { subtotal: 14500000, discount: 0, tax: 2610000, total: 17110000 }, terms: 'Installation and payment terms supplied by admin.' }] };
  if (path === '/api/engineer/tickets') return { items: [{ _id: 'ticket-one', ticketNumber: 'VR1-TEST-001', issueCategory: 'Performance', priority: 'High', status: 'Open', description: 'Inspect machine performance and complete the service report.', customer: { name: customer.name, mobile: customer.mobile }, machine: { machineCode: 'VR1-TEST-MACHINE', productType: 'Hydraulic lift', model: 'HL-4000' } }] };
  if (path === '/api/sales/access') return { permissions: ['view','create','edit','export'], role: 'admin' };
  if (path === '/api/payment-options') return { customers: [customer], staff: [{ _id: 'sales-one', name: 'Gopal Salesperson' }], onlineAvailable: false };
  if (path === '/api/me/revenue' || path === '/api/admin/revenue') return { rows: [], totals: { confirmed: 400000, pending: 100000, refunds: 10000, netRevenue: 390000 } };
  if (path === '/api/sales') return { items: [{ _id: 'sale-one', customerId: customer, salespersonId: { name: 'Gopal Salesperson' }, product: 'Hydraulic workshop lift with extended specification', totalAmount: 17110000, netPaid: 400000, balance: 16710000, paymentStatus: 'partial' }] };
  if (path === '/api/sales/sale-one/payments') return { items: [{ _id: 'payment-one', amount: 400000, method: 'bank transfer', status: 'pending', reference: 'LONG-REFERENCE-123456789', createdAt: '2026-10-31T12:00:00Z', refunds: [], audit: [{ action: 'recorded', actorName: 'Gopal Salesperson', at: '2026-10-31T12:00:00Z' }] }] };
  if (path === '/api/finance/account') return emptyAccount;
  if (path === '/api/finance/options') return { staff: [], jobs: [], customers: [{ id: customer._id, type: 'crm', name: customer.name }] };
  if (path === '/api/finance/summary') return { rows: [], totals: { collectedRevenue: 0, approvedExpenses: 0, contribution: 0, outstandingAdvance: 0, overdueCount: 0 } };
  return { items: [] };
};
const probe = `<script>
if(location.pathname.endsWith('/nearby'))Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:success=>success({coords:{latitude:19,longitude:73,accuracy:12}})},configurable:true});
if(location.search.includes('flow=verify'))localStorage.removeItem('machine:SCANTEST');
if(location.pathname.startsWith('/admin')){localStorage.setItem('nexus-token','admin-test');localStorage.setItem('nexus-user',JSON.stringify({id:'admin-one',role:'admin',name:'System Administrator'}));}
localStorage.setItem('sales-token','sales-test');localStorage.setItem('sales-user',JSON.stringify({id:'sales-one',role:'sales',name:'Gopal Salesperson'}));localStorage.setItem('engineer-token','engineer-test');localStorage.setItem('engineer-user',JSON.stringify({id:'engineer-one',role:'engineer',name:'Aarav Engineer'}));
window.addEventListener('load',()=>setTimeout(async()=>{
if(/view=(detail|keyboard)/.test(location.search)){document.querySelector('.directory-person,.field-quote-card')?.click();await new Promise(r=>setTimeout(r,500));}
if(location.pathname.endsWith('/payments')) {document.querySelector('.payment-sale-choice')?.click();const form=document.querySelector('.payment-create');if(form)form.open=true;await new Promise(r=>setTimeout(r,500));}
if(location.pathname.endsWith('/nearby')) {document.querySelector('.nearby-controls button')?.click();await new Promise(r=>setTimeout(r,500));}
if(location.search.includes('flow=verify')) {
 const wait=selector=>new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{const el=document.querySelector(selector);if(el){clearInterval(timer);resolve(el);}else if(++n>100){clearInterval(timer);reject(new Error('Missing '+selector));}},50);});
 try {
  const enter=async(el,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,100));};
  const phone=await wait('.qr-customer-verification input[type=tel]');await enter(phone,'9000000010');phone.form.requestSubmit();
  const otp=await wait('input[autocomplete=one-time-code]');await enter(otp,'123456');otp.form.requestSubmit();
  await wait(location.pathname.startsWith('/m/')?'.customer-greeting':'.qr-scan-details');
 }catch(e){document.body.dataset.flowError=e.message;}
}
if(location.search.includes('view=keyboard')){const input=[...document.querySelectorAll('.directory-details input')].at(-1);input?.focus();Object.defineProperty(window.visualViewport,'height',{configurable:true,value:Math.max(280,innerHeight-260)});window.visualViewport.dispatchEvent(new Event('resize'));await new Promise(r=>setTimeout(r,200));}
const viewport=document.documentElement.clientWidth; const main=document.querySelector('.staff-main'); const nav=document.querySelector('.staff-bottom-nav');
if(location.search.includes('bottom=1')&&main)main.scrollTop=main.scrollHeight;
const endReached=!location.search.includes('bottom=1')||(main&&Math.abs(main.scrollHeight-main.clientHeight-main.scrollTop)<2);
const overflows=[...document.querySelectorAll('.staff-shell *')].filter(e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>0&&s.position!=='absolute'&&(r.right>viewport+1||r.left < -1)}).slice(0,15).map(e=>({tag:e.tagName,cls:e.className,width:Math.round(e.getBoundingClientRect().width),right:Math.round(e.getBoundingClientRect().right)}));
const smallInputs=[...document.querySelectorAll('.staff-shell input:not([type=checkbox]),.staff-shell select,.staff-shell textarea')].filter(e=>e.getBoundingClientRect().width>0&&parseFloat(getComputedStyle(e).fontSize)<16).map(e=>({tag:e.tagName,type:e.type,size:getComputedStyle(e).fontSize}));
const focused=document.activeElement?.getBoundingClientRect();const mainRect=main?.getBoundingClientRect();const focusedVisible=!location.search.includes('view=keyboard')||(focused&&mainRect&&focused.top>=mainRect.top-1&&focused.bottom<=mainRect.bottom+1);
const data={endReached,smallInputs,focusedVisible,detailVisible:Boolean(document.querySelector('.directory-grid.has-selection,.field-quote-view')),query:location.search,path:location.pathname,flowError:document.body.dataset.flowError||null,nearbyResults:document.querySelectorAll('.nearby-card').length,paymentRecords:document.querySelectorAll('.payment-record').length,verifiedView:Boolean(document.querySelector('.customer-greeting,.qr-scan-details')),viewport,innerWidth,documentWidth:document.documentElement.scrollWidth,mainWidth:main?.clientWidth,mainScroll:main?.scrollWidth,nav:nav?{top:nav.getBoundingClientRect().top,bottom:nav.getBoundingClientRect().bottom,height:nav.getBoundingClientRect().height}:null,height:window.visualViewport?.height||innerHeight,overflows};
const result=document.createElement('pre');result.id='mobile-audit-result';result.style.display='none';result.textContent=JSON.stringify(data);document.body.append(result);
},3000));</script>`;
const server=createServer(async(req,res)=>{
 try { const url=new URL(req.url,'http://localhost'); if(url.pathname.startsWith('/api/')){res.setHeader('content-type','application/json');return res.end(JSON.stringify(fixture(url.pathname,req.headers.authorization?.includes('engineer')?'engineer':'sales')));}
 const path=resolve(root,'.'+decodeURIComponent(url.pathname)); if(!path.startsWith(root)) {res.statusCode=403;return res.end();}
 let bytes; let file=path; try{bytes=await readFile(file);}catch{file=join(root,'index.html');bytes=await readFile(file);}
 const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'}[extname(file)]||'application/octet-stream';res.setHeader('content-type',mime);
 if(mime==='text/html') bytes=Buffer.from(bytes.toString().replace(/<link[^>]+https:\/\/fonts[^>]+>/g,'').replace('<script type="module"',probe+'<script type="module"'));
 res.end(bytes);
 }catch(e){res.statusCode=500;res.end(e.message);}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser; let socket;
try {
 const profile = join(output, 'cdp-profile-' + Date.now()); await mkdir(profile, { recursive: true });
 browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
 let endpoint;
 for(let i=0;i<100;i++){try{const lines=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/);endpoint='ws://127.0.0.1:'+lines[0]+lines[1];break;}catch{await new Promise(r=>setTimeout(r,100));}}
 if(!endpoint)throw new Error('Chrome debugging endpoint unavailable');
 socket=new WebSocket(endpoint);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 let sequence=0;const pending=new Map();socket.addEventListener('message',e=>{const data=JSON.parse(e.data);if(data.id&&pending.has(data.id)){const task=pending.get(data.id);pending.delete(data.id);data.error?task.reject(new Error(data.error.message)):task.resolve(data.result);}});
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
 const routes=process.argv.slice(2).length?process.argv.slice(2):['/sales','/sales/quotations','/sales/expenses','/engineer','/engineer/customers','/engineer/expenses'];
 const sizes=(process.env.MOBILE_AUDIT_SIZES||'320x740,333x740,390x740').split(',').map(size=>size.split('x').map(Number));
 for(const [width,height] of sizes)for(const route of routes){
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true},sessionId);
  await send('Page.enable',{},sessionId);await send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}${route}`},sessionId);
  const result=await send('Runtime.evaluate',{expression:`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{const result=document.getElementById('mobile-audit-result');if(result){clearInterval(timer);resolve(result.textContent);}else if(n++>200){clearInterval(timer);reject(new Error('Layout did not render'));}},50);})`,awaitPromise:true,returnByValue:true},sessionId);
  if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));
  const data=JSON.parse(result.result.value);console.log(JSON.stringify(data));
  const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},sessionId);await writeFile(join(output,route.replace(/[^a-z0-9-]/gi,'-').slice(1)+'-'+width+'x'+height+'.png'),Buffer.from(shot.data,'base64'));
  if(!data.endReached||data.smallInputs.length||!data.focusedVisible||(/[?&]view=(detail|keyboard)/.test(route)&&!data.detailVisible)||(route.endsWith('/payments')&&data.paymentRecords!==1)||(route.endsWith('/nearby')&&data.nearbyResults!==1)||data.documentWidth>data.viewport+1||data.mainScroll>data.mainWidth+1||data.overflows.length||data.flowError||(!route.includes('as=customer')&&!route.includes('/m/')&&!route.startsWith('/admin')&&!data.nav)||(data.nav&&data.nav.bottom>data.height+1))process.exitCode=1;
  await send('Target.closeTarget',{targetId});
 }
 await send('Browser.close');
}finally{socket?.close();if(browser&&browser.exitCode===null)browser.kill();await new Promise(r=>server.close(r));}