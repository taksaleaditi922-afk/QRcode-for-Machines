import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import companyRouter from '../src/company-routes.js';
import coreRouter from '../src/routes.js';
import { createScanRouter } from '../src/qr/qr-scan-routes.js';
import { SalesCustomer } from '../src/sales-models.js';
import { Machine, OtpChallenge } from '../src/models.js';
import { QrCode } from '../src/qr/qr-model.js';
test('customer QR number matching accepts saved contacts without OTP and keeps accounts isolated', {timeout:120000}, async()=>{
 const database=await createMySqlFixture();let server;
 try {
  await connectMySql(database.uri);
  const customer=await SalesCustomer.create({name:'Workshop',mobile:'9000000011',ownerMobile:'9000000012',managerMobile:'9000000013',contacts:[{name:'Operator',role:'operator',mobile:'9000000014'}],address:'Workshop road'});
  const other=await SalesCustomer.create({name:'Other workshop',mobile:'9000000021',address:'Other road'});
  const machine=await Machine.create({machineCode:'PHONEACCESS1',status:'installed',salesCustomer:customer._id,productType:'Lift',invoiceNumber:'INV-2026-42',invoiceDate:'2026-01-15',installationDate:'2026-02-01'});
  await Machine.create({machineCode:'PRIVATEPHONE1',status:'installed',salesCustomer:other._id});
  const qr=await QrCode.create({code:'QR-'+'D'.repeat(24),batchId:'phone-access',status:'assigned',customerType:'crm',customerId:customer._id,customerKey:'crm:'+customer.id});
  const app=express();app.use(express.json());app.use('/company',companyRouter);app.use('/scan',createScanRouter());app.use(coreRouter);app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}));
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  const call=async(path,body,token)=>{const r=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
  let ownerToken;
  for(const mobile of ['9000000011','+919000000012','9000000013','9000000014']){
   const access=await call('/company/access',{mobile});assert.equal(access.status,200,access.data.message);assert.equal(jwt.decode(access.data.token).identityVerified,'phone-match');
   const account=await call('/company/account',null,access.data.token);assert.equal(account.status,200);assert.equal(account.data.machines.length,1);assert.equal(account.data.machines[0]._id,machine.id);assert.equal(account.data.machines[0].invoiceNumber,'INV-2026-42');assert.equal(Object.hasOwn(account.data.machines[0], 'warrantyExpiryDate'), false);
   if(mobile.includes('0012'))ownerToken=access.data.token;
  }
  assert.equal((await call('/company/access',{mobile:'9000000099'})).status,403);
  assert.equal((await call('/company/access',{mobile:'123'})).status,422);
  const access=await call('/scan/access',{code:qr.code,mobile:'9000000013'});assert.equal(access.status,200,access.data.message);
  assert.equal((await call('/scan/'+qr.code+'/me',null,access.data.token)).status,200);
  assert.equal((await call('/tickets/products',null,access.data.token)).data.items[0]._id,machine.id);
  assert.equal((await call('/scan/access',{code:qr.code,mobile:'9000000021'})).status,403);
  assert.equal(await OtpChallenge.countDocuments(),0,'number matching must not generate or send an OTP');
  await SalesCustomer.updateOne({_id:customer._id},{$set:{ownerMobile:'9000000088'}});
  assert.equal((await call('/company/account',null,ownerToken)).status,403,'removed numbers lose access');
  await QrCode.updateOne({_id:qr._id},{$inc:{version:1}});
  assert.equal((await call('/scan/'+qr.code+'/me',null,access.data.token)).status,403);
 } finally {if(server)await new Promise(resolve=>server.close(resolve));await disconnectMySql();await database.stop();}
});
