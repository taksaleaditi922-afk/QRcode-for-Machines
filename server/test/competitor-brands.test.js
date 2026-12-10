import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import brands, { CompetitorBrand } from '../src/competitor-brands.js';
import field from '../src/field-routes.js';
import { User, Customer, Machine } from '../src/models.js';
import { config } from '../src/config.js';
import { currentIST } from '../../client/src/report-time.js';

test('report time defaults to current IST, including day rollover',()=>{
 assert.deepEqual(currentIST(new Date('2026-12-09T18:35:00Z')),{date:'2026-12-10',time:'00:05'});
 assert.deepEqual(currentIST(new Date('2026-12-10T08:16:00Z')),{date:'2026-12-10',time:'13:46'});
});
test('brand master and customer entry share searchable names and persist optional machine photo',{timeout:120000},async()=>{
 const database=await createMySqlFixture();let server;
 try{
  await connectMySql(database.uri);
  const admin=await User.create({name:'Admin',email:'brands-admin@test.invalid',role:'admin',passwordHash:'fixture'});
  const sales=await User.create({name:'Sales',email:'brands-sales@test.invalid',role:'sales',passwordHash:'fixture'});
  const app=express();app.use(express.json());app.use('/competitor-brands',brands);app.use(field);app.use((e,_req,res,_next)=>res.status(e.status||500).json({message:e.message}));
  server=await new Promise(resolve=>{const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));});
  const call=async(person,path,method='GET',body)=>{const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{'Content-Type':'application/json',...(person?{Authorization:'Bearer '+jwt.sign({id:person.id,role:person.role},config.jwtSecret)}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,data:await response.json()};};
  assert.equal((await call(null,'/competitor-brands')).status,401);
  assert.equal((await call(sales,'/competitor-brands','POST',{name:'Bosch'})).status,403);
  assert.equal((await call(admin,'/competitor-brands','POST',{name:'Bosch'})).status,201);
  assert.equal((await call(admin,'/competitor-brands','POST',{name:'bosch'})).status,409);
  const photo={filename:'a'.repeat(32)+'.jpg',url:'/uploads/'+'a'.repeat(32)+'.jpg'};
  const body={name:'Brand workshop',mobile:'9000011200',address:'Workshop address',competitorBrands:'Bosch, New Brand',machinePhoto:photo,location:{latitude:19,longitude:73}};
  const created=await call(sales,'/field/customers','POST',body);assert.equal(created.status,201,created.data.message);assert.equal(created.data.machinePhoto.url,photo.url);
  const available=await call(sales,'/competitor-brands');assert.deepEqual(available.data.items.map(item=>item.name).sort(),['Bosch','New Brand']);assert.equal(await CompetitorBrand.countDocuments(),2);
  const list=await call(admin,'/field/customers');assert.equal(list.data.items.find(item=>item._id===created.data._id).machinePhoto.url,photo.url);
  assert.equal((await call(admin,'/field/customers','POST',{...body,name:'Invalid photo customer',mobile:'9000011201',machinePhoto:{filename:'fake.jpg',url:'/uploads/fake.jpg'}})).status,422);
  const machine=await Machine.create({machineCode:'BRANDREGISTERED1'});
  const registered=await Customer.create({name:'Registered workshop',mobile:'9000011220',address:'Registered workshop road',serialNumber:'SERIAL-REGISTERED',machine:machine._id});
  const registeredUpdate=await call(admin,`/field/customers/registered/${registered.id}`,'PATCH',{name:registered.name,mobile:registered.mobile,address:registered.address,version:0,competitorBrands:'Other Brand',machinePhoto:photo});
  assert.equal(registeredUpdate.status,200,registeredUpdate.data.message);assert.equal(registeredUpdate.data.competitorBrands,'Other Brand');assert.equal(registeredUpdate.data.machinePhoto.url,photo.url);
  assert.ok((await call(admin,'/competitor-brands')).data.items.some(item=>item.name==='Other Brand'));
  const removed=await call(admin,`/field/customers/crm/${created.data._id}`,'PATCH',{...created.data,machinePhoto:null,version:created.data.version});assert.equal(removed.status,200,removed.data.message);assert.equal(removed.data.machinePhoto,null);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));await disconnectMySql();await database.stop();}
});
