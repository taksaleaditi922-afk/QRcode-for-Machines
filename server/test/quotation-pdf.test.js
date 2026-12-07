import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import { User } from '../src/models.js';
import { SalesCustomer, Product, Quotation } from '../src/sales-models.js';
import pdfRouter from '../src/quotation-pdf-routes.js';
import { config } from '../src/config.js';
import { amountInWords, createQuotationPdf, placeOfSupply, quotationTaxRows } from '../src/quotation-pdf.js';
import { calculate } from '../src/sales-domain.js';
import { quotationDefaultExpiry } from '../../client/src/quotation-draft.js';

test('estimate amount words, calendar validity and tax summary preserve paise and place of supply',()=>{
  assert.equal(amountInWords(885000),'Eight Thousand Eight Hundred and Fifty only');assert.equal(amountInWords(63719940),'Six Lakh Thirty Seven Thousand One Hundred and Ninety Nine and Forty Paise only');assert.equal(amountInWords(0),'Zero only');assert.throws(()=>amountInWords(-1));
  assert.equal(quotationDefaultExpiry(Date.parse('2026-11-30T10:00:00Z')),'2027-02-28');
  const items=calculate([{name:'Service',quantity:1,unitPrice:7500,tax:18,discount:0}]).items;
  assert.equal(placeOfSupply({gstin:'36AALCK2191A1ZQ'}).label,'36-Telangana');
  assert.deepEqual(quotationTaxRows(items,{state:'36-Telangana'}).map(row=>[row.type,row.tax]),[['IGST',135000]]);
  assert.deepEqual(quotationTaxRows(items,{state:'Maharashtra'}).map(row=>[row.type,row.tax]),[['CGST',67500],['SGST',67500]]);
  assert.equal(quotationTaxRows(items,{state:'Maharashtra'},'36-Telangana')[0].type,'IGST');
  assert.equal(quotationTaxRows(items,{})[0].type,'GST');
});
test('estimate PDF supports the reference table and multiple product pages',async()=>{
  const base={number:'TEST-1638',customerSnapshot:{name:'Example Workshop',mobile:'9000000000',state:'Telangana',address:'Workshop road'},items:[{name:'Service charge',model:'Wheel Alignment',quantity:1,unitPrice:7500,discount:0,tax:18,hsn:'998719',unit:'NOS'}]};
  const pdf=await createQuotationPdf(base);assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  const many=await createQuotationPdf({...base,items:Array.from({length:30},(_,index)=>({...base.items[0],name:'Product '+index,quantity:2}))});assert.ok(many.length>pdf.length);
});
test('quotation PDFs use server catalogue prices, customer ownership and discount approval',{timeout:120000},async()=>{
  const database=await createMySqlFixture();let server;
  try{
    await connectMySql(database.uri);
    const [admin,sales,other,service]=await User.create(['admin','sales','sales','service'].map((role,index)=>({name:'PDF '+index,email:'pdf'+index+'@test.invalid',role,passwordHash:'fixture'})));
    const customer=await SalesCustomer.create({name:'PDF Workshop',mobile:'9000000081',address:'PDF workshop road',state:'Telangana',gstin:'36AALCK2191A1ZQ'});
    const product=await Product.create({name:'Service charge',model:'Wheel Alignment',itemType:'service',hsn:'998719',unit:'NOS',price:7500,stock:0,tax:18,standardDiscount:10});
    const app=express();app.use(express.json());app.use(pdfRouter);app.use((error,_req,res,_next)=>res.status(error.status||500).json({message:error.message}));server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
    async function call(user,path,body){const response=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+jwt.sign({id:user.id,role:user.role},config.jwtSecret)}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:response.status,headers:response.headers,data:response.headers.get('content-type')?.includes('application/pdf')?Buffer.from(await response.arrayBuffer()):await response.json()};}
    const body={customer:customer.id,customerType:'crm',items:[{product:product.id,quantity:1,discount:0,unitPrice:1,hsn:'FORGED'}]};
    assert.equal((await call(null,'/quotation-preview',body)).status,401);assert.equal((await call(service,'/quotation-preview',body)).status,403);
    const preview=await call(sales,'/quotation-preview',body);assert.equal(preview.status,200);assert.equal(preview.headers.get('content-type'),'application/pdf');assert.equal(preview.data.subarray(0,5).toString(),'%PDF-');
    assert.equal((await call(sales,'/quotation-preview',{...body,items:[{product:product.id,quantity:1,discount:11}]})).status,403);
    const quote=await Quotation.create({number:'PDF-SAVED',clientId:'pdf-test',salesperson:sales._id,customer:customer._id,customerSnapshot:customer.toObject(),items:calculate([{...body.items[0],name:product.name,unitPrice:7500,tax:18}]).items,totals:{total:885000},validUntil:new Date('2099-01-01'),terms:'Payment as agreed.',approvalRequired:true});
    assert.equal((await call(other,'/quotations/'+quote.id+'/pdf')).status,404);assert.equal((await call(sales,'/quotations/'+quote.id+'/pdf')).status,403);
    quote.approvedBy=admin._id;await quote.save();const saved=await call(sales,'/quotations/'+quote.id+'/pdf');assert.equal(saved.status,200);assert.match(saved.headers.get('content-disposition'),/estimate-PDF-SAVED.pdf/);assert.equal(saved.headers.get('cache-control'),'private, no-store');
  }finally{if(server)await new Promise(resolve=>server.close(resolve));await disconnectMySql();await database.stop();}
});
