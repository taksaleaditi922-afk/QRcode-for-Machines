import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import router from '../src/routes.js';
import { User, Engineer, Machine, Installation, Ticket } from '../src/models.js';
import { SalesCustomer } from '../src/sales-models.js';
import { config } from '../src/config.js';

test('dashboard exposes accurate operational counts, active work queue and period-specific activity',{timeout:120000},async()=>{
  const database=await createMySqlFixture();let server;
  try{
    await connectMySql(database.uri);
    const [admin,service,sales]=await User.create(['admin','service','sales'].map(role=>({name:role,email:role+'@dashboard.invalid',role,passwordHash:'fixture'})));
    const engineer=await Engineer.create({name:'Dashboard Engineer',mobile:'9000000022'});
    const customer=await SalesCustomer.create({name:'Dashboard Workshop',mobile:'9000000021',address:'Workshop road Pune'});
    const machines=await Machine.create(['registered','installed','generated'].map((status,index)=>({machineCode:'DASHBOARD00'+index,status,productType:'Lift',serialNumber:'DASH-'+index,salesCustomer:customer._id,createdAt:new Date('2026-06-10T05:00:00Z')})));
    await Installation.create({machine:machines[1]._id,installationDate:new Date('2026-06-11T05:00:00Z'),siteAddress:'Workshop road',customerName:customer.name,customerMobile:customer.mobile,serialNumber:'DASH-1',productType:'Lift'});
    for(const [index,status] of ['Open','Open','In Progress','Resolved','Closed'].entries())await Ticket.create({ticketNumber:'DASH-'+index,machine:machines[0]._id,salesCustomer:customer._id,issueCategory:'Noise',description:'Dashboard test request',status,...(index===1?{assignedTo:service._id}:{}),...(index===2?{assignedEngineer:engineer._id}:{}),createdAt:new Date(`2026-06-${10+index}T05:00:00Z`)});
    const app=express();app.use(express.json());app.use(router);app.use((error,_req,res,_next)=>res.status(error.status||500).json({message:error.message}));server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
    async function call(user,path){const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{headers:user?{Authorization:'Bearer '+jwt.sign({id:user.id,role:user.role},config.jwtSecret)}:{}});return{status:response.status,data:await response.json()};}
    assert.equal((await call(null,'/dashboard')).status,401);assert.equal((await call(sales,'/dashboard')).status,403);
    for(const user of [admin,service]){
      const result=await call(user,'/dashboard');assert.equal(result.status,200,result.data.message);
      assert.equal(result.data.stats.machines,3);assert.equal(result.data.stats.installed,1);assert.equal(result.data.stats.registered,1);assert.equal(result.data.stats.openTickets,3);assert.equal(result.data.stats.unassignedTickets,1);
      assert.deepEqual(result.data.activeTickets.map(ticket=>ticket.ticketNumber),['DASH-0','DASH-1','DASH-2']);assert.ok(result.data.activeTickets.every(ticket=>ticket.customer.name==='Dashboard Workshop'));assert.equal(result.data.recentTickets.length,5);assert.equal(result.data.recentTickets[0].ticketNumber,'DASH-4');
    }
    const selected=await call(admin,'/management-dashboard?from=2026-06-01&to=2026-06-30');assert.equal(selected.status,200);assert.equal(selected.data.service.tickets,5);assert.equal(selected.data.service.open,3);assert.equal(selected.data.installation.completed,1);assert.equal(selected.data.trend.reduce((sum,row)=>sum+row.tickets,0),5);assert.equal(selected.data.trend.reduce((sum,row)=>sum+row.installations,0),1);
    const empty=await call(admin,'/management-dashboard?from=2026-05-01&to=2026-05-31');assert.equal(empty.data.service.tickets,0);assert.equal(empty.data.installation.completed,0);
  }finally{if(server)await new Promise(resolve=>server.close(resolve));await disconnectMySql();await database.stop();}
});
