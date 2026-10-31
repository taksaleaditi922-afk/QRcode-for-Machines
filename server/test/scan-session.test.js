import test from 'node:test';
import assert from 'node:assert/strict';
import { safeReturnTo, loginDestination, staffSession } from '../../client/src/qr/scan-session.js';
const qr='/q/QR-'+'A'.repeat(24);
test('scan login return destinations reject external URLs and arbitrary app pages',()=>{
 assert.equal(safeReturnTo(qr),qr);assert.equal(safeReturnTo('/m/SCANTEST/customer'),'/m/SCANTEST/customer');assert.equal(safeReturnTo('/m/SCANTEST/engineer'),'/m/SCANTEST/engineer');
 for(const path of ['https://evil.invalid','//evil.invalid','/admin/service/team','javascript:alert(1)',qr+'?redirect=evil','/m/SCANTEST/../../admin','%2F%2Fevil.invalid',undefined])assert.equal(safeReturnTo(path),null);
 const previous=globalThis.window;try{globalThis.window={location:{search:'?returnTo='+encodeURIComponent(qr)}};assert.equal(loginDestination('/sales'),qr);globalThis.window.location.search='?returnTo='+encodeURIComponent('https://evil.invalid');assert.equal(loginDestination('/sales'),'/sales');}finally{globalThis.window=previous;}
});
test('scan identity prefers the active staff login instead of an older engineer session',()=>{
 const previous=globalThis.localStorage;const store=new Map([['engineer-token','old-engineer'],['sales-token','current-sales'],['nexus-token','admin'],['vr1-active-role','sales']]);globalThis.localStorage={getItem:key=>store.get(key)||null};
 try{assert.deepEqual(staffSession(),{role:'sales',token:'current-sales',prefix:'sales'});store.set('vr1-active-role','admin');assert.equal(staffSession().prefix,'nexus');store.clear();assert.equal(staffSession(),null);}finally{globalThis.localStorage=previous;}
});
