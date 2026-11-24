// Browser smoke test against deterministic API fixtures; never connects to production.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, extname, sep } from 'node:path';
import { spawn } from 'node:child_process';
const root = resolve('client/dist'), output = resolve('.logs/attendance-browser');
await mkdir(output, { recursive: true });
const key = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const employeeId = 'a'.repeat(24);
const openWorkdays = new Map();
let employeeRemoved = false;
const settings = { gpsRequired: false, selfieRequired: false, geofenceRadius: 0, officeLatitude: 0, officeLongitude: 0, graceMinutes: 15, earlyGraceMinutes: 0, fullDayMinutes: 480, halfDayMinutes: 240, overtimeAfterMinutes: 480, overtimeEnabled: true, breaksPaid: false, maxBreakMinutes: 60, automaticAbsent: true, weeklyOffs: [0] };
const fixture = role => ({ settings, shifts: [], profiles: [], leaveTypes: [], holidays: [], requests: [], employees: employeeRemoved ? [] : [{ _id: employeeId, name: 'Test Employee', role: 'engineer' }], assigned: { profile: {}, shift: {} }, balances: [], openRecord: openWorkdays.get(role) || null, todayRecord: null });
let actions = [];
const recordQueries = [];
function monthlyRows(from, to, role) {
  const rows = [];
  for (let date = Date.parse(from); date <= Date.parse(to); date += 86400000) {
    const dateKey = new Date(date).toISOString().slice(0, 10), day = Number(dateKey.slice(8));
    const status = dateKey > key ? 'not-marked' : dateKey === key || [3, 14].includes(day) ? 'present' : new Date(date).getUTCDay() === 0 ? 'weekly-off' : 'absent';
    const row = { engineer: employeeId, engineerName: 'Test Employee', employeeRole: role === 'admin' ? 'engineer' : role, dateKey, shiftName: 'General (09:30–18:30)', status, netMinutes: null, breakMinutes: 0, lateMinutes: day === 3 ? 5 : 0, earlyMinutes: 0, overtimeMinutes: 0 };
    if (status === 'present') Object.assign(row, { punchInAt: dateKey + 'T09:31:00+05:30', punchOutAt: dateKey + 'T18:30:00+05:30', netMinutes: 509, punchInPhoto: { url: '/uploads/selfie.svg' }, punchOutPhoto: { url: '/uploads/selfie.svg' }, punchInLocation: { latitude: 19.2, longitude: 72.9, name: 'Assigned office' }, punchOutLocation: { latitude: 19.2, longitude: 72.9, name: 'Assigned office' } });
    rows.push(row);
  }
  return rows;
}
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/uploads/selfie.svg') { res.setHeader('content-type', 'image/svg+xml'); return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#e6f1eb"/><circle cx="32" cy="23" r="11" fill="#728a7d"/><path d="M10 64V52a22 22 0 0144 0v12" fill="#145c4a"/></svg>'); }
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('content-type', 'application/json');
      const role = req.headers.authorization?.includes('engineer') ? 'engineer' : req.headers.authorization?.includes('sales') ? 'sales' : 'admin';
      if (url.pathname === '/api/field/session') return res.end(JSON.stringify({ user: { id: employeeId, role, name: 'Test Employee' } }));
      if (url.pathname === '/api/attendance/context') return res.end(JSON.stringify(fixture(role)));
      if (url.pathname === '/api/attendance/records') { recordQueries.push(Object.fromEntries(url.searchParams)); return res.end(JSON.stringify({ items: monthlyRows(url.searchParams.get('from'), url.searchParams.get('to'), role), summary: {} })); }
      if (url.pathname === '/api/admin/engineer-attendance') return res.end(JSON.stringify({ items: [], total: 0, page: 1, pages: 0 }));
      if (url.pathname === '/api/engineer/attendance') return res.end(JSON.stringify({ today: null, items: [] }));
      if (url.pathname === '/api/uploads' && req.method === 'POST') { for await (const _chunk of req) {} return res.end(JSON.stringify({ filename: 'a'.repeat(32) + '.jpg', url: '/uploads/' + 'a'.repeat(32) + '.jpg' })); }
      if (req.method === 'DELETE' && url.pathname.startsWith('/api/attendance/employees/')) { employeeRemoved = true; return res.end(JSON.stringify({ message: 'Employee deleted.' })); }
      if (req.method !== 'GET') {
        if (['/api/attendance/punch/in', '/api/attendance/punch/out'].includes(url.pathname)) {
          const chunks = []; for await (const chunk of req) chunks.push(chunk);
          const payload = JSON.parse(Buffer.concat(chunks).toString());
          if (payload.location?.latitude !== 19.2 || payload.location?.longitude !== 72.9) { res.statusCode = 422; return res.end(JSON.stringify({ message: 'Browser punch must include GPS.' })); }
          if (!payload.photo?.url) { res.statusCode = 422; return res.end(JSON.stringify({ message: 'Browser punch must include a captured selfie.' })); }
          if (url.pathname.endsWith('/in')) openWorkdays.set(role, { engineer: employeeId, dateKey: key, punchInAt: new Date().toISOString(), breaks: [], policySnapshot: settings });
          else openWorkdays.delete(role);
        }
        actions.push(url.pathname); return res.end(JSON.stringify({ item: {} }));
      }
      return res.end(JSON.stringify({ items: [] }));
    }
    let file = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root + sep) && file !== root) { res.statusCode = 403; return res.end(); }
    let bytes; try { bytes = await readFile(file); } catch { file = join(root, 'index.html'); bytes = await readFile(file); }
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' }[extname(file)] || 'application/octet-stream';
    res.setHeader('content-type', mime);
    if (mime === 'text/html') bytes = Buffer.from(bytes.toString().replace(/<link[^>]+https:\/\/fonts[^>]+>/g, '').replace('<script type="module"', `<script>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(success){success({coords:{latitude:19.2,longitude:72.9,accuracy:8}})}}});for(const role of ['engineer','sales','nexus']){localStorage.setItem(role+'-token',role+'-test');localStorage.setItem(role+'-user',JSON.stringify({id:'${employeeId}',name:'Test Employee',role:role==='nexus'?'admin':role}));}</script><script type="module"`));
    res.end(bytes);
  } catch (e) { res.statusCode = 500; res.end(e.message); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
let browser, socket;
try {
  const profile = join(output, 'profile-' + Date.now()); await mkdir(profile, { recursive: true });
  browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-gpu', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let endpoint;
  for (let i = 0; i < 100; i++) { try { const lines = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).trim().split(/\r?\n/); endpoint = 'ws://127.0.0.1:' + lines[0] + lines[1]; break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  if (!endpoint) throw new Error('Chrome debugging endpoint unavailable');
  socket = new WebSocket(endpoint); await new Promise((r, reject) => { socket.addEventListener('open', r, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0; const pending = new Map();
  socket.addEventListener('message', e => { const data = JSON.parse(e.data); if (pending.has(data.id)) { const task = pending.get(data.id); pending.delete(data.id); data.error ? task.reject(new Error(data.error.message)) : task.resolve(data.result); } });
  const send = (method, params = {}, sessionId) => new Promise((r, reject) => { const id = ++sequence; pending.set(id, { resolve: r, reject }); socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  for (const width of [360, 1440]) for (const role of ['engineer', 'sales', 'admin']) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }); const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 }, sessionId);
    await send('Page.enable', {}, sessionId);
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/${role}/attendance` }, sessionId);
    const evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
    await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(document.querySelector(${JSON.stringify(role === 'admin' ? '.attendance-roster-row' : '.attendance-calendar button')})){clearInterval(timer);resolve(true)}else if(++n>200){clearInterval(timer);reject(Error('Attendance failed to render'))}},50)})`);
    if (role === 'admin') {
      assert.equal(await evaluate(`document.querySelectorAll('.attendance-calendar').length`), 0);
      const rosterShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId); await writeFile(join(output, `admin-roster-${width}.png`), Buffer.from(rosterShot.data, 'base64'));
      assert.equal(await evaluate(`document.querySelector('.employee-delete-button[title="Delete employee"]').getBoundingClientRect().width <= 30`), true);
      await evaluate(`document.querySelector('.employee-delete-button[title="Delete employee"]').click()`);
      assert.equal(await evaluate(`!!document.querySelector('.employee-delete-confirm')`), true);
      await evaluate(`document.querySelector('.employee-delete-confirm button').click()`);
      assert.equal(await evaluate(`!!document.querySelector('.attendance-roster-row')`), true);
      await evaluate(`document.querySelector('.attendance-roster-open').click()`);
    }
    assert.equal(await evaluate(`document.querySelectorAll('.attendance-calendar button').length`), Number(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate()));
    assert.equal(await evaluate(`document.querySelectorAll('.attendance-weekday').length`), 7);
    assert.equal(await evaluate(`document.querySelectorAll('.attendance-table-wrap').length`), 0);
    const measure = await evaluate(`({width:innerWidth,document:document.documentElement.scrollWidth,main:document.querySelector('.staff-main,.admin-content').clientWidth,scroll:document.querySelector('.staff-main,.admin-content').scrollWidth,errors:[...document.querySelectorAll('.alert-error')].map(e=>e.textContent)})`);
    assert.equal(measure.errors.length, 0); assert.ok(measure.document <= measure.width + 1, JSON.stringify({ role, width, measure })); assert.ok(measure.scroll <= measure.main + 1, JSON.stringify({ role, width, measure }));
    await evaluate(`document.querySelector('.attendance-calendar').scrollIntoView({block:'center'})`);
    const calendarShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId); await writeFile(join(output, `${role}-calendar-${width}.png`), Buffer.from(calendarShot.data, 'base64'));
    await evaluate(`document.querySelector('.attendance-calendar .attendance-day-present').click()`);
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="Attendance details"]')`), true);
    assert.equal(await evaluate(`document.querySelectorAll('.attendance-punch-event img').length`), 2);
    const detailShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId); await writeFile(join(output, `${role}-details-${width}.png`), Buffer.from(detailShot.data, 'base64'));
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    assert.equal(await evaluate(`!!document.querySelector('.attendance-modal')`), false);
    await evaluate(`{const input=document.querySelector('[aria-label="Attendance month"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'2027-02');input.dispatchEvent(new Event('input',{bubbles:true}));}`);
    await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(document.querySelectorAll('.attendance-calendar button').length===28&&!document.querySelector('.attendance-controls [role=status]')){clearInterval(timer);resolve(true)}else if(++n>200){clearInterval(timer);reject(Error('Month selection failed'))}},50)})`);
    assert.equal(recordQueries.at(-1).from, '2027-02-01'); assert.equal(recordQueries.at(-1).to, '2027-02-28');
    const tabs = role === 'admin' ? ['Approvals & leave', 'Shifts & assignments', 'Attendance settings'] : ['Leave & regularisation'];
    for (const label of tabs) { await evaluate(`[...document.querySelectorAll('.attendance-tabs button')].find(b=>b.textContent===${JSON.stringify(label)}).click()`); assert.equal(await evaluate(`document.querySelectorAll('form form').length`), 0); }
    if (role !== 'admin') {
      await evaluate(`[...document.querySelectorAll('.attendance-tabs button')].find(b=>b.textContent==='Daily attendance').click()`);
      assert.equal(await evaluate(`document.querySelectorAll('.attendance-punch-panel input[type=file]').length`), 0);
      await evaluate(`window.originalCamera=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Denied','NotAllowedError'));document.querySelector('.attendance-camera button').click()`);
      await evaluate(`new Promise(resolve=>setTimeout(resolve,100))`);
      assert.ok((await evaluate(`document.querySelector('.attendance-camera [role=alert]').textContent`)).includes('permission is blocked'));
      await evaluate(`navigator.mediaDevices.getUserMedia=window.originalCamera`);
      for (const action of ['in', 'out']) {
        await evaluate(`document.querySelector('.attendance-camera button').click()`);
        await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{const capture=[...document.querySelectorAll('.attendance-camera button')].find(b=>b.textContent==='Capture selfie');if(capture&&!capture.disabled){clearInterval(timer);window.cameraTracks=document.querySelector('.attendance-camera video').srcObject.getTracks();resolve(true)}else if(++n>200){clearInterval(timer);reject(Error('Camera failed to start'))}},50)})`);
        await evaluate(`[...document.querySelectorAll('.attendance-camera button')].find(b=>b.textContent==='Capture selfie').click()`);
        await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(document.querySelector('.attendance-camera img')){clearInterval(timer);resolve(true)}else if(++n>100){clearInterval(timer);reject(Error('Selfie not captured'))}},50)})`);
        assert.equal(await evaluate(`window.cameraTracks.every(track=>track.readyState==='ended')`), true);
        const before = actions.filter(p => p === '/api/attendance/punch/' + action).length;
        await evaluate(`[...document.querySelectorAll('.attendance-punch-panel .attendance-actions button')].find(b=>b.textContent===${JSON.stringify('Punch ' + action)}).click()`);
        await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(document.querySelector('.attendance-controls .info-note')&&!document.querySelector('.attendance-controls [role=status]:not(.info-note)')){clearInterval(timer);resolve(true)}else if(++n>200){clearInterval(timer);reject(Error('Camera punch failed'))}},50)})`);
        assert.equal(actions.filter(p => p === '/api/attendance/punch/' + action).length, before + 1);
        assert.equal(await evaluate(`document.querySelectorAll('.attendance-camera img').length`), 0);
      }
    }
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId); await writeFile(join(output, `${role}-${width}.png`), Buffer.from(shot.data, 'base64'));
    if (role === 'admin' && width === 1440) {
      await evaluate(`[...document.querySelectorAll('.attendance-tabs button')].find(b=>b.textContent==='Daily attendance').click()`);
      await evaluate(`document.querySelector('.employee-delete-button[title="Delete employee"]').click()`);
      await evaluate(`document.querySelector('.employee-delete-confirm .button-danger').click()`);
      await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(!document.querySelector('.attendance-roster-row')){clearInterval(timer);resolve(true)}else if(++n>200){clearInterval(timer);reject(Error('Employee was not removed'))}},50)})`);
      assert.equal(await evaluate(`document.querySelectorAll('.attendance-roster-row').length`), 0);
    }
    console.log(`PASS ${role} ${width}px: render, navigation, dialog, overflow${role !== 'admin' ? ', punch action' : ''}`);
    await send('Target.closeTarget', { targetId });
  }
  {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }); const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 900, deviceScaleFactor: 1, mobile: true }, sessionId);
    await send('Page.enable', {}, sessionId); await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/sales` }, sessionId);
    const evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
    await evaluate(`new Promise((resolve,reject)=>{let n=0;const timer=setInterval(()=>{if(document.querySelector('.directory-sales-toolbar button')){clearInterval(timer);resolve(true)}else if(++n>200){clearInterval(timer);reject(Error('Customer directory failed to render'))}},50)})`);
    await evaluate(`document.querySelector('.directory-sales-toolbar button').click()`);
    await evaluate(`[...document.querySelectorAll('.customer-party-tabs button')].find(b=>b.textContent==='Additional fields').click()`);
    const setInput = async (name, value) => evaluate(`{const input=document.querySelector('[name=${name}]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));}`);
    await setInput('ownerName', 'Workshop Owner'); await setInput('ownerMobile', '9000000081');
    await evaluate(`document.querySelector('.customer-owner-manager-toggle input').click()`);
    assert.deepEqual(await evaluate(`['managerName','managerMobile'].map(name=>document.querySelector('[name='+name+']').value)`), ['Workshop Owner', '9000000081']);
    assert.equal(await evaluate(`document.querySelector('[name=managerName]').readOnly&&document.querySelector('[name=managerMobile]').readOnly`), true);
    await setInput('ownerMobile', '9000000082'); assert.equal(await evaluate(`document.querySelector('[name=managerMobile]').value`), '9000000082');
    await evaluate(`document.querySelector('.customer-owner-manager-toggle input').click()`);
    assert.equal(await evaluate(`document.querySelector('[name=managerName]').readOnly`), false);
    await setInput('managerName', 'Separate Manager'); assert.equal(await evaluate(`document.querySelector('[name=ownerName]').value`), 'Workshop Owner');
    await evaluate(`document.querySelector('[name=ownerName]').scrollIntoView({block:'center'})`);
    assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth+1`), true);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId); await writeFile(join(output, 'customer-owner-manager-360.png'), Buffer.from(shot.data, 'base64'));
    console.log('PASS customer contacts: owner phone, checkbox copy, live sync, untick and mobile layout');
    await send('Target.closeTarget', { targetId });
  }
  await send('Browser.close');
} finally { socket?.close(); if (browser && browser.exitCode === null) browser.kill(); await new Promise(r => server.close(r)); }
