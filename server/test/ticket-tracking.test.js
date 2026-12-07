import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTrackedTicket } from '../../client/src/ticket-tracking.js';
test('tracking works with company verification and skips expired or unrelated machine sessions', async()=>{
 const calls=[]; const ticket={ticketNumber:'TKT-ONE',status:'Assigned',assignedEngineer:{name:'Installer'}};
 const result=await loadTrackedTicket(async(_path,options)=>{
  const token=options.headers.Authorization;calls.push(token);
  if(token==='Bearer expired')throw Object.assign(new Error('Expired'),{status:401});
  return {items:token==='Bearer company'?[ticket]:[]};
 },['expired','other-machine','company','company'],'TKT-ONE');
 assert.equal(result,ticket);assert.deepEqual(calls,['Bearer expired','Bearer other-machine','Bearer company']);
});
test('tracking requires verified ownership and preserves network failures', async()=>{
 await assert.rejects(loadTrackedTicket(async()=>({items:[]}),[],'PRIVATE'),/Verify/);
 await assert.rejects(loadTrackedTicket(async()=>({items:[]}),['unrelated'],'PRIVATE'),/not available/);
 const error=Object.assign(new Error('Server unavailable'),{status:503});
 await assert.rejects(loadTrackedTicket(async()=>{throw error;},['company'],'TKT-ONE'),e=>e===error);
});
