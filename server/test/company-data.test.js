import bcrypt from 'bcryptjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import companyRouter from '../src/company-routes.js';
import machineRouter, { machineValues } from '../src/machine-data-routes.js';
import fieldRouter from '../src/field-routes.js';
import salesRouter from '../src/sales-routes.js';
import routes from '../src/routes.js';
import { User, Customer, Machine, OtpChallenge } from '../src/models.js';
import { SalesCustomer, Product, Quotation, SalesOrder } from '../src/sales-models.js';
import { duplicateFields, duplicateMatches, matchesPhone, matchesPhoneHash } from '../src/customer-identity.js';
import { phoneHash } from '../src/qr/scan-service.js';
import { config } from '../src/config.js';
import { randomUUID } from 'node:crypto';

test('duplicate rules ignore blank values, normalize names, and count phones as one field',()=>{
  assert.deepEqual(duplicateFields({},{}),[]);
  assert.equal(duplicateMatches({name:'Same',mobile:'9000000001'},[{name:'Same',mobile:'9000000001'}]).length,1);
  assert.equal(duplicateMatches({name:'Different',mobile:'9000000001'},[{name:'Same',mobile:'9000000001'}]).length,0);
  assert.equal(duplicateFields({name:' Acme Ltd. ',ownerName:'Ravi',mobile:'+91 90000 00001'},{name:'ACME LTD',ownerName:'ravi',ownerMobile:'9000000001'}).length,3);
  assert.equal(duplicateFields({mobile:'9000000001',ownerMobile:'9000000002'},{mobile:'9000000001',ownerMobile:'9000000002'}).length,1);
  assert.ok(matchesPhone({contacts:[{mobile:'9000000001'}]},'+91 9000000001'));
  assert.ok(matchesPhoneHash({managerMobile:'9000000001'},phoneHash('9000000001')));
  assert.throws(()=>machineValues({product:new mongoose.Types.ObjectId().toString(),serialNumber:'S1',purchaseDate:'2026-02-30'}),/valid/);
});
test('shared QR, multi-contact access, removal revocation, duplicate review, machine mapping and discount policy', {timeout:120000},async()=>{
  const mongo=await MongoMemoryServer.create();let server;const emails=config.backOfficeEmails;config.backOfficeEmails=[];
  try {
    await mongoose.connect(mongo.getUri());
    const admin=await User.create({name:'Admin',email:'data-admin@test.invalid',passwordHash:'test',role:'admin'});
    const sales=await User.create({name:'Sales',email:'data-sales@test.invalid',passwordHash:'test',role:'sales'});
    const app=express();app.use(express.json());app.use('/company',companyRouter);app.use('/field',machineRouter);app.use(fieldRouter);app.use('/sales',salesRouter);app.use(routes);app.use((error,_req,res,_next)=>res.status(error.status||500).json({message:error.message}));
    server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
    const token=user=>jwt.sign({id:user.id,role:user.role},config.jwtSecret);
    const call=async(auth,path,method='GET',body)=>{const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,data:await response.json()};};
    const qr=await call(null,'/company/qr');assert.equal(qr.status,200);assert.ok(qr.data.url.endsWith('/start'));
    const customer=await SalesCustomer.create({name:'Acme Workshop',mobile:'9000000001',ownerName:'Ravi',pinCode:'400001',address:'Workshop road Thane',contacts:[{name:'Operator',role:'operator',mobile:'9000000002'}]});
    const duplicate=await call(token(admin),'/field/customers','POST',{name:' acme workshop ',mobile:'9000000003',pinCode:'400001',address:'Another workshop road'});
    assert.equal(duplicate.status,409);assert.equal(duplicate.data.matches[0]._id,customer.id);
    await OtpChallenge.create({mobile:'9000000002',purpose:'company-access',codeHash:await bcrypt.hash('654321',4),expiresAt:new Date(Date.now()+300000)});
    const verified=await call(null,'/company/verify','POST',{mobile:'9000000002',otp:'654321',location:{latitude:19,longitude:73}});assert.equal(verified.status,200,verified.data.message);
    const operator=verified.data.token;assert.equal(jwt.verify(operator,config.jwtSecret).scanLocation.latitude,19);
    assert.equal((await call(null,'/company/verify','POST',{mobile:'9000000002',otp:'654321'})).status,401);
    const installed=await Machine.create({machineCode:'COMPANY001',salesCustomer:customer._id,status:'installed',productType:'Lift',serialNumber:'LIFT-001'});
    const historical=await Customer.create({name:'Acme Workshop',mobile:'9000000001',machine:installed._id,serialNumber:'LIFT-001'});installed.registeredCustomer=historical._id;await installed.save();
    const account=await call(operator,'/company/account');assert.equal(account.status,200,account.data.message);assert.equal(account.data.machines.length,1);
    assert.equal((await call(operator,'/tickets/products')).data.items.length,1);
    assert.equal((await call(null,'/company/account')).status,401);
    customer.contacts=[];await customer.save();assert.equal((await call(operator,'/company/account')).data.machines.length,0);assert.equal((await call(operator,'/tickets/products')).data.items.length,0);
    const product=await Product.create({name:'Hydraulic lift',model:'L2',itemCode:'LIFT2',price:100,stock:5,tax:18});
    const payload={product:product.id,serialNumber:'MAPPED-001',modelNumber:'L2-2026',purchaseDate:'2026-01-02',manufacturingDate:'2025-12-01',installationDate:'2026-01-03',coverageStatus:'AMC'};
    assert.equal((await call(token(sales),`/field/customers/crm/${customer.id}/machines`,'POST',payload)).status,403);
    const mapped=await call(token(admin),`/field/customers/crm/${customer.id}/machines`,'POST',payload);assert.equal(mapped.status,201,mapped.data.message);assert.equal(mapped.data.coverageStatus,'AMC');assert.ok(mapped.data.qrUrl.endsWith('/start'));assert.equal(mapped.data.status,'installed');
    assert.equal((await call(token(admin),`/field/customers/crm/${customer.id}/machines`,'POST',payload)).status,422);
    assert.equal((await call(token(sales),'/sales/policy','PUT',{standardDiscount:10,version:0})).status,403);
    assert.equal((await call(token(admin),'/sales/policy','PUT',{standardDiscount:10,version:0})).status,200);
    assert.equal((await call(token(admin),'/sales/policy','PUT',{standardDiscount:20,version:0})).status,409);
    for(const [discount,required] of [[10,false],[11,true]]){
      const quote=await call(token(sales),'/sales/quotations','POST',{clientId:randomUUID(),customer:customer.id,customerType:'crm',items:[{product:product.id,quantity:1,discount}],terms:'Standard terms',validUntil:'2099-01-01'});
      assert.equal(quote.status,201,quote.data.message);assert.equal(quote.data.approvalRequired,required);assert.equal(quote.data.approvalStatus,required?'pending':'not-required');
      if(required){assert.equal((await call(token(sales),'/sales/quotations/'+quote.data._id+'/discount-approval','POST',{version:1})).status,403);const approved=await call(token(admin),'/sales/quotations/'+quote.data._id+'/discount-approval','POST',{version:1});assert.equal(approved.status,200,approved.data.message);assert.equal(approved.data.approvalStatus,'approved');assert.equal(await SalesOrder.countDocuments(),0);assert.equal((await call(token(admin),'/sales/quotations/'+quote.data._id+'/discount-approval','POST',{version:1})).status,409);}
    }
    const generated=await call(token(admin),'/machines/generate','POST',{quantity:2});assert.equal(generated.status,201);assert.equal(generated.data.machines[0].qrUrl,generated.data.machines[1].qrUrl);
    const form=new FormData();form.append('file',new Blob(['customerPhone,productCode,serialNumber,modelNumber,purchaseDate,manufacturingDate,installationDate,coverageStatus\n9000000001,LIFT2,IMPORT-001,L2,2026-01-02,2025-12-01,,Warranty\n9000000001,LIFT2,IMPORT-001,L2,,,,AMC']), 'machines.csv');
    const preview=await fetch(`http://127.0.0.1:${server.address().port}/field/machine-import`,{method:'POST',headers:{Authorization:'Bearer '+token(admin)},body:form});const result=await preview.json();assert.equal(preview.status,200,result.message);assert.equal(result.validCount,1);assert.equal(result.issues.length,1);assert.equal(await Machine.countDocuments({serialNumber:'IMPORT-001'}),0);
    const committed=await fetch(`http://127.0.0.1:${server.address().port}/field/machine-import?commit=true`,{method:'POST',headers:{Authorization:'Bearer '+token(admin)},body:form});const imported=await committed.json();assert.equal(committed.status,200,imported.message);assert.equal(imported.importedCount,1);assert.equal(await Machine.countDocuments({serialNumber:'IMPORT-001'}),1);
    const lookup=await call(token(admin),'/field/machine-lookup?search=9000000001');assert.equal(lookup.status,200);assert.equal(lookup.data.items.length,3);
    customer.mobile='9000000003';await customer.save();
    const formerContact=jwt.sign({role:'company-customer',identityVerified:'otp',phoneHash:phoneHash('9000000001')},config.jwtSecret);
    const revoked=await call(formerContact,'/company/account');assert.equal(revoked.status,200);assert.equal(revoked.data.machines.length,0);assert.equal(revoked.data.customers.length,0);
  } finally {config.backOfficeEmails=emails;if(server)await new Promise(resolve=>server.close(resolve));await mongoose.disconnect();await mongo.stop();}
});
