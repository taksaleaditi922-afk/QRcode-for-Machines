import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import {MongoMemoryServer} from 'mongodb-memory-server';
import router from '../src/service-report-routes.js';
import coreRouter from '../src/routes.js';
import {User,Engineer,Machine,Ticket} from '../src/models.js';
import {SalesCustomer} from '../src/sales-models.js';
import {config} from '../src/config.js';
test('service report MIS filters IST dates, preserves CRM names, exports report content and restricts access',{timeout:120000},async()=>{
 const mongo=await MongoMemoryServer.create();let server;const recipients=config.backOfficeEmails;config.backOfficeEmails=[];
 try{
 await mongoose.connect(mongo.getUri());
 const admin=await User.create({name:'Admin',email:'mis-admin@test.invalid',role:'admin',passwordHash:'fixture'}),sales=await User.create({name:'Sales',email:'mis-sales@test.invalid',role:'sales',passwordHash:'fixture'}),service=await User.create({name:'Service',email:'mis-service@test.invalid',role:'service',passwordHash:'fixture'});
 const engineer=await Engineer.create({name:'Technician',mobile:'9000000091'}),customer=await SalesCustomer.create({name:'MIS workshop',mobile:'9000000092',address:'Thane'}),machine=await Machine.create({machineCode:'MIS001',productType:'Lift',serialNumber:'SN-1'});
 const photo={filename:'a'.repeat(32)+'.jpg',url:'/uploads/'+'a'.repeat(32)+'.jpg'};
 const report={reportType:'Service',trainingRecipientName:'Operator',trainingRecipientMobile:'9000000092',managerName:'Manager',managerMobile:'9000000092',ownerName:'Owner',ownerMobile:'9000000092',mechanicName:'Mechanic',mechanicMobile:'9000000092',state:'Maharashtra',district:'Thane',city:'Thane',pinCode:'400615',location:{latitude:19.27,longitude:72.96},attendancePhoto:photo,reportText:'Replaced faulty valve and tested machine.',submittedAt:new Date('2026-11-23T19:00:00Z'),submittedByName:'Original technician',submittedBy:engineer._id};
 await Ticket.create({ticketNumber:'MIS-TICKET',machine:machine._id,salesCustomer:customer._id,issueCategory:'Performance',description:'Lift not working',assignedEngineer:engineer._id,serviceReport:report});
 const app=express();app.use(express.json());app.use('/reports',router);app.use(coreRouter);app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}));server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const call=(user,path)=>fetch(`http://127.0.0.1:${server.address().port}/reports${path}`,{headers:user?{Authorization:'Bearer '+jwt.sign({id:user.id,role:user.role},config.jwtSecret)}:{}});
 assert.equal((await call(null,'/')).status,401);assert.equal((await call(sales,'/')).status,403);
 const response=await call(service,'/?from=2026-11-24&to=2026-11-24');assert.equal(response.status,200);const result=await response.json();assert.equal(result.total,1);assert.equal(result.items[0].customer.name,'MIS workshop');assert.equal(result.summary.service,1);assert.equal(result.items[0].serviceReport.submittedByName,'Original technician');
 assert.equal((await (await call(admin,'/?to=2026-11-23')).json()).total,0);assert.equal((await call(admin,'/?from=2026-02-30')).status,422);assert.equal((await call(admin,'/?reportType=Other')).status,422);
 const exported=await call(admin,'/export.xlsx?from=2026-11-24');assert.equal(exported.status,200);const book=new ExcelJS.Workbook();await book.xlsx.load(Buffer.from(await exported.arrayBuffer()));const sheet=book.worksheets[0];assert.equal(sheet.rowCount,2);assert.equal(sheet.getCell('C2').value,'MIS workshop');assert.equal(sheet.getCell('D2').value,'Original technician');assert.equal(sheet.getCell('K2').value,report.reportText);
 const next=await Ticket.create({ticketNumber:'MIS-FLOW',machine:machine._id,salesCustomer:customer._id,issueCategory:'Noise',description:'Pump noise',assignedEngineer:engineer._id});
 const outsider=await Engineer.create({name:'Other engineer',mobile:'9000000095'});
 const send=async(person,path,body,method='POST')=>fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt.sign({id:person.id,role:'engineer'},config.jwtSecret)},body:JSON.stringify(body)});
 const entry={...report,latitude:19.27,longitude:72.96};
 assert.equal((await send(outsider,'/engineer/tickets/'+next.id+'/report',entry)).status,404);
 assert.equal((await send(engineer,'/engineer/tickets/'+next.id+'/report',{...entry,latitude:undefined})).status,422);
 const submitted=await send(engineer,'/engineer/tickets/'+next.id+'/report',entry);assert.equal(submitted.status,201);assert.equal((await submitted.json()).ticket.serviceReport.submittedByName,engineer.name);
 assert.equal((await send(engineer,'/engineer/tickets/'+next.id+'/status',{status:'Resolved',note:'Valve tested and working'},'PATCH')).status,200);
 assert.equal((await (await call(admin,'/')).json()).total,2);
 }finally{config.backOfficeEmails=recipients;if(server)await new Promise(resolve=>server.close(resolve));await mongoose.disconnect();await mongo.stop();}
});
