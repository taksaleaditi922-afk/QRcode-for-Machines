import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import router from '../src/qr/qr-routes.js';
import { QrCode } from '../src/qr/qr-model.js';
import { User, Engineer } from '../src/models.js';
import { SalesCustomer } from '../src/sales-models.js';
import { config } from '../src/config.js';
import { parse, linkSchema } from '../src/qr/qr-validation.js';
const gps = () => ({ latitude: 18.52, longitude: 73.85, accuracy: 10, capturedAt: new Date().toISOString() });
test('QR GPS validation rejects missing, impossible, future and stale captures', () => {
  const data = { requestId: randomUUID(), customerType: 'crm', customerId: 'a'.repeat(24), gps: gps() };
  for(const changes of [{gps:undefined},{gps:{...gps(),latitude:91}},{gps:{...gps(),longitude:-181}},{gps:{...gps(),capturedAt:new Date(Date.now()-8*86400000).toISOString()}},{gps:{...gps(),capturedAt:new Date(Date.now()+3600000).toISOString()}}]) assert.throws(()=>parse(linkSchema,{...data,...changes}));
});
test('QR batches, linking, replay, concurrency, RBAC and audited admin corrections', { timeout:120000 }, async()=>{
 const mongo=await MongoMemoryServer.create();let server;
 try{
  await mongoose.connect(mongo.getUri());await QrCode.init();
  const admin=await User.create({name:'QR Admin',email:'qradmin@test.invalid',role:'admin',passwordHash:'fixture'});
  const sales=await User.create({name:'QR Sales',email:'qrsales@test.invalid',role:'sales',passwordHash:'fixture'});
  const service=await User.create({name:'QR Service',email:'qrservice@test.invalid',role:'service',passwordHash:'fixture'});
  const e1=await Engineer.create({name:'Engineer One',mobile:'9000000001'});const e2=await Engineer.create({name:'Engineer Two',mobile:'9000000002'});
  const engineer={id:e1.id,role:'engineer'};const other={id:e2.id,role:'engineer'};
  const c1=await SalesCustomer.create({name:'First workshop',mobile:'9000000010',address:'Pune workshop road'});const c2=await SalesCustomer.create({name:'Second workshop',mobile:'9000000011',address:'Dadar workshop road'});
  const app=express();app.use(express.json());app.use(router);app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}));
  server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s));});
  async function call(user,path,method='GET',body){const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{'Content-Type':'application/json',...(user?{Authorization:`Bearer ${jwt.sign({id:user.id,role:user.role},config.jwtSecret)}`}:{})},body:body?JSON.stringify(body):undefined});const data=response.headers.get('content-type')?.includes('application/json')?await response.json():new Uint8Array(await response.arrayBuffer());return{status:response.status,data};}
  assert.equal((await call(null,'/')).status,401);assert.equal((await call(service,'/')).status,403);
  assert.equal((await call(sales,'/batches','POST',{quantity:3})).status,403);assert.equal((await call(admin,'/batches','POST',{quantity:501})).status,422);
  const batch=await call(admin,'/batches','POST',{quantity:4});assert.equal(batch.status,201);assert.equal(new Set(batch.data.items.map(i=>i.code)).size,4);
  const [a,b,c,d]=batch.data.items.map(i=>i.code);
  assert.match(a,/^QR-[A-F0-9]{24}$/);assert.equal(batch.data.items[0].status,'unassigned');assert.equal(batch.data.items[0].customerId,null);
  const payloadURL=new URL(batch.data.items[0].url);assert.equal(payloadURL.pathname,'/q/'+a);assert.equal(payloadURL.search,'');assert.ok(!batch.data.items[0].url.includes(c1.name));
  assert.equal((await call(null,'/'+a)).status,401);assert.equal((await call(sales,'/'+a)).data.status,'unassigned');assert.equal((await call(sales,'/'+a+'/image')).status,403);assert.equal((await call(admin,'/'+a+'/image')).status,200);
  const body={requestId:randomUUID(),customerType:'crm',customerId:c1.id,gps:gps()};
  assert.equal((await call(sales,'/'+a+'/link','POST',body)).status,403);assert.equal((await call(admin,'/'+a+'/link','POST',body)).status,403);
  assert.equal((await call(engineer,'/QR-'+ '0'.repeat(24)+'/link','POST',body)).status,404);
  let linked=await call(engineer,'/'+a+'/link','POST',body);assert.equal(linked.status,200);assert.equal(linked.data.customerId,c1.id);assert.deepEqual(linked.data.installationLocation.coordinates,[73.85,18.52]);assert.equal(linked.data.assignedBy,e1.id);
  assert.equal((await call(engineer,'/'+a+'/link','POST',body)).data.replayed,true);assert.equal((await QrCode.findOne({code:a})).audit.filter(e=>e.action==='linked').length,1);
  assert.equal((await call(other,'/'+a+'/link','POST',{...body,requestId:randomUUID(),customerId:c2.id})).status,409);
  assert.equal((await call(engineer,'/'+b+'/link','POST',{...body,requestId:randomUUID()})).status,409);
  const race=await Promise.all([call(engineer,'/'+b+'/link','POST',{...body,requestId:randomUUID(),customerId:c2.id}),call(other,'/'+c+'/link','POST',{...body,requestId:randomUUID(),customerId:c2.id})]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  assert.equal((await QrCode.countDocuments({status:'assigned'})),2);
  assert.equal((await call(engineer,'/'+a+'/unlink','POST',{requestId:randomUUID(),version:linked.data.version,reason:'Test correction'})).status,403);
  assert.equal((await call(admin,'/'+a+'/unlink','POST',{requestId:randomUUID(),version:99,reason:'Test correction'})).status,409);
  let unlinked=await call(admin,'/'+a+'/unlink','POST',{requestId:randomUUID(),version:linked.data.version,reason:'Incorrect sticker linked'});assert.equal(unlinked.status,200);assert.equal(unlinked.data.customerId,null);assert.equal(unlinked.data.status,'unassigned');
  const assignedC2=await QrCode.findOne({customerKey:'crm:'+c2.id,status:'assigned'});
  const reassigned=await call(admin,'/'+assignedC2.code+'/reassign','POST',{requestId:randomUUID(),version:assignedC2.version,reason:'Move to correct customer',customerType:'crm',customerId:c1.id,gps:gps()});assert.equal(reassigned.status,200);assert.equal(reassigned.data.customerId,c1.id);
  const audit=(await call(admin,'/'+assignedC2.code)).data.audit;assert.ok(audit.some(e=>e.action==='reassigned'&&e.actorName===admin.name&&e.fromCustomer==='crm:'+c2.id));
  const deactivated=await call(admin,'/'+d+'/deactivate','POST',{requestId:randomUUID(),version:0,reason:'Damaged sticker'});assert.equal(deactivated.status,200);assert.equal(deactivated.data.status,'deactivated');assert.equal((await call(engineer,'/'+d+'/link','POST',{...body,requestId:randomUUID(),customerId:c2.id})).status,409);
  assert.equal((await call(engineer,'/customer?customerType=crm&customerId='+c1.id)).data.qr.code,assignedC2.code);
  await Engineer.updateOne({_id:e1.id},{active:false});assert.equal((await call(engineer,'/'+a)).status,403);
  await User.updateOne({_id:admin.id},{role:'sales'});assert.equal((await call(admin,'/batches','POST',{quantity:1})).status,403);
 }finally{if(server)await new Promise(r=>server.close(r));await mongoose.disconnect();await mongo.stop();}
});
