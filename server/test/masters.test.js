import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import salesRouter from '../src/sales-routes.js';
import categoryRouter, { ProductCategory } from '../src/product-categories.js';
import { CustomerCategory } from '../src/customer-categories.js';
import { User } from '../src/models.js';
import { Product, Quotation, SalesAudit, SalesCustomer } from '../src/sales-models.js';
import { config } from '../src/config.js';
import { requiresDiscountApproval } from '../src/sales-policy.js';

test('per-line discount limits override the fallback, including explicit zero',()=>{
  assert.equal(requiresDiscountApproval([{discount:15,standardDiscount:20},{discount:4,standardDiscount:5}],10),false);
  assert.equal(requiresDiscountApproval([{discount:6,standardDiscount:5}],10),true);
  assert.equal(requiresDiscountApproval([{discount:1,standardDiscount:0}],20),true);
  assert.equal(requiresDiscountApproval([{discount:10,standardDiscount:null}],10),false);
});

test('masters: category integrity, per-product discounts, permissions, edit conflicts and quotation snapshots',{timeout:120000},async()=>{
  const database=await createMySqlFixture();let server;
  try{
    await connectMySql(database.uri);await ProductCategory.init();
    const admin=await User.create({name:'Master Admin',email:'master-admin@test.invalid',role:'admin',passwordHash:'fixture'});
    const sales=await User.create({name:'Master Sales',email:'master-sales@test.invalid',role:'sales',passwordHash:'fixture'});
    const app=express();app.use(express.json());app.use('/sales',salesRouter);app.use('/product-categories',categoryRouter);app.use((error,_req,res,_next)=>res.status(error.status||500).json({message:error.message}));
    server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
    async function call(user,path,method='GET',body){const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+jwt.sign({id:user.id,role:user.role},config.jwtSecret)}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:response.status,data:await response.json()};}
    assert.equal((await call(null,'/sales/discount-master')).status,401);
    assert.equal((await call(sales,'/sales/discount-master')).status,403);
    assert.equal((await call(sales,'/product-categories','POST',{name:'Blocked'})).status,403);
    const category=await call(admin,'/product-categories','POST',{name:'Workshop equipment'});assert.equal(category.status,201);
    const sub=await call(admin,'/product-categories','POST',{name:'Lifts',parent:category.data._id});assert.equal(sub.status,201);
    assert.equal((await call(admin,'/product-categories','POST',{name:'Workshop Equipment'})).status,409);
    assert.equal((await call(sales,'/product-categories')).data.items.length,2);
    const customerCategory=await CustomerCategory.create({name:'Customer group',key:'customer group'});
    const body={name:'Lift',price:1000,stock:10,category:category.data._id,subCategory:sub.data._id};
    assert.equal((await call(admin,'/sales/products','POST',{...body,category:customerCategory.id})).status,422);
    const created=await call(admin,'/sales/products','POST',body);assert.equal(created.status,201,created.data.message);assert.equal(created.data.category,category.data._id);
    const product=created.data;
    assert.equal((await call(admin,'/sales/discount-master/'+product._id,'PUT',{standardDiscount:101,updatedAt:product.updatedAt})).status,422);
    assert.equal((await call(sales,'/sales/discount-master/'+product._id,'PUT',{standardDiscount:20,updatedAt:product.updatedAt})).status,403);
    const updated=await call(admin,'/sales/discount-master/'+product._id,'PUT',{standardDiscount:20,updatedAt:product.updatedAt});assert.equal(updated.status,200,updated.data.message);
    assert.equal((await call(admin,'/sales/discount-master/'+product._id,'PUT',{standardDiscount:30,updatedAt:product.updatedAt})).status,409);
    await call(admin,'/sales/policy','PUT',{standardDiscount:10,version:0});
    const second=await Product.create({name:'Balancer',price:500,stock:10,standardDiscount:5});
    const customer=await SalesCustomer.create({name:'Workshop',mobile:'9000000088',address:'Workshop road Pune'});
    const quoteBody={clientId:randomUUID(),customer:customer.id,customerType:'crm',validUntil:'2099-01-01',terms:'Standard terms',items:[{product:product._id,quantity:1,discount:15,standardDiscount:100},{product:second.id,quantity:1,discount:5,standardDiscount:100}]};
    const quote=await call(sales,'/sales/quotations','POST',quoteBody);assert.equal(quote.status,201,quote.data.message);assert.equal(quote.data.approvalRequired,false);assert.deepEqual(quote.data.items.map(item=>item.standardDiscount),[20,5]);
    const excess=await call(sales,'/sales/quotations','POST',{...quoteBody,clientId:randomUUID(),items:[{product:second.id,quantity:1,discount:6,standardDiscount:100}]});assert.equal(excess.data.approvalRequired,true);
    const zero=await call(admin,'/sales/discount-master/'+product._id,'PUT',{standardDiscount:0,updatedAt:updated.data.updatedAt});assert.equal(zero.status,200);
    const old=await Quotation.findById(quote.data._id);assert.equal(old.items[0].standardDiscount,20);assert.equal(old.approvalRequired,false);assert.equal(requiresDiscountApproval(old.items,old.standardDiscount),false);
    const zeroQuote=await call(sales,'/sales/quotations','POST',{...quoteBody,clientId:randomUUID(),items:[{product:product._id,quantity:1,discount:1}]});assert.equal(zeroQuote.data.approvalRequired,true);
    const reset=await call(admin,'/sales/discount-master/'+product._id,'PUT',{standardDiscount:null,updatedAt:zero.data.updatedAt});assert.equal(reset.data.standardDiscount,null);
    const fallbackQuote=await call(sales,'/sales/quotations','POST',{...quoteBody,clientId:randomUUID(),items:[{product:product._id,quantity:1,discount:10}]});assert.equal(fallbackQuote.data.approvalRequired,false);assert.equal(fallbackQuote.data.items[0].standardDiscount,10);
    assert.ok(await SalesAudit.exists({entity:'product',entityId:product._id,action:'update_discount_rule'}));
    const search=await call(admin,'/sales/discount-master?search=balancer');assert.equal(search.data.total,1);assert.equal(search.data.items[0].standardDiscount,5);
    assert.equal((await call(admin,'/sales/discount-master?search=%5B')).status,200);
  }finally{if(server)await new Promise(resolve=>server.close(resolve));await disconnectMySql();await database.stop();}
});
