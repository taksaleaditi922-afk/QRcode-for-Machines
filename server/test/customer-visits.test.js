import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import router from '../src/customer-visit-routes.js';
import {CustomerVisit} from '../src/customer-visit-model.js';
import {AttendanceProfile} from '../src/attendance-models.js';
import {User,Engineer,EngineerAttendanceRecord} from '../src/models.js';
import {SalesCustomer} from '../src/sales-models.js';
import {config} from '../src/config.js';
test('customer visits require GPS/selfies, isolate employees, enforce assigned sites and handle concurrent retries',{timeout:120000},async()=>{
 const database=await createMySqlFixture();let server;
 try{
 await connectMySql(database.uri);await CustomerVisit.init();
 const admin=await User.create({name:'Admin',email:'visit-admin@test.invalid',role:'admin',passwordHash:'fixture'}),sales=await User.create({name:'Sales',email:'visit-sales@test.invalid',role:'sales',passwordHash:'fixture'}),other=await User.create({name:'Other',email:'visit-other@test.invalid',role:'sales',passwordHash:'fixture'}),doc=await Engineer.create({name:'Engineer',mobile:'9000000093'}),engineer={id:doc.id,role:'engineer'};
 const customer=await SalesCustomer.create({name:'Visit workshop',mobile:'9000000094',address:'Thane',location:{latitude:19.27,longitude:72.96}});
 const app=express();app.use(express.json());app.use(router);app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}));server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 async function call(user,path,body){const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+jwt.sign({id:user.id,role:user.role},config.jwtSecret)}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,data:await response.json()};}
 const photo={filename:'a'.repeat(32)+'.jpg',url:'/uploads/'+'a'.repeat(32)+'.jpg'},body={requestId:randomUUID(),customerType:'crm',customerId:customer.id,location:{latitude:19.27,longitude:72.96},photo};
 assert.equal((await call(null,'/context')).status,401);assert.equal((await call(admin,'/in',body)).status,403);
 assert.equal((await call(sales,'/in',{...body,location:undefined})).status,422);assert.equal((await call(sales,'/in',{...body,photo:undefined})).status,422);
 const results=await Promise.all([call(sales,'/in',body),call(sales,'/in',body)]);assert.ok(results.every(row=>[200,201].includes(row.status)));assert.equal(await CustomerVisit.countDocuments(),1);
 const row=results[0].data;assert.equal(row.customerName,'Visit workshop');assert.equal(row.employeeRole,'sales');assert.equal((await call(sales,'/in',{...body,requestId:randomUUID()})).status,409);
 assert.equal((await call(other,'/'+row._id+'/out',{requestId:randomUUID(),location:body.location,photo})).status,404);assert.equal((await call(other,'/')).data.total,0);
 await AttendanceProfile.create({employee:sales._id,role:'sales',locationRestriction:{enabled:true,latitude:19.27,longitude:72.96,radius:100,name:'Customer site'}});
 const out={requestId:randomUUID(),location:body.location,photo};assert.equal((await call(sales,'/'+row._id+'/out',{...out,location:{latitude:0,longitude:0}})).status,422);
 const finished=await call(sales,'/'+row._id+'/out',out);assert.equal(finished.status,200);assert.equal(finished.data.active,false);assert.ok(finished.data.punchOutAt);assert.equal((await call(sales,'/'+row._id+'/out',out)).status,200);
 assert.equal((await call(sales,'/in',{...body,requestId:randomUUID(),location:{latitude:0,longitude:0}})).status,422);
 assert.equal((await call(engineer,'/in',{...body,requestId:randomUUID()})).status,201);
 assert.equal((await call(admin,'/')).data.total,2);assert.equal(await EngineerAttendanceRecord.countDocuments(),0);
 const exported=await fetch(`http://127.0.0.1:${server.address().port}/export.xlsx`,{headers:{Authorization:'Bearer '+jwt.sign({id:admin.id,role:'admin'},config.jwtSecret)}});assert.equal(exported.status,200);assert.ok((await exported.arrayBuffer()).byteLength>1000);
 assert.equal((await call(admin,'/?from=2026-02-30')).status,422);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));await disconnectMySql();await database.stop();}
});
