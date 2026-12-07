import test from 'node:test';
import assert from 'node:assert/strict';
import {deploymentIssues} from '../src/deployment-check.js';
import {serveProductionClient} from '../src/production-client.js';
import express from 'express';
import {fileURLToPath} from 'node:url';
const valid={NODE_ENV:'production',MYSQL_DATABASE_URL:'mysql://user:password@db.example.com:3306/fixture',JWT_SECRET:'x'.repeat(64),SALES_PII_KEY:'a'.repeat(64),PUBLIC_APP_URL:'https://app.example.com',CLIENT_URL:'https://app.example.com',ADMIN_EMAIL:'admin@example.com',ADMIN_PASSWORD:'FixturePassword123!',TWILIO_ACCOUNT_SID:'fixture',TWILIO_AUTH_TOKEN:'fixture',TWILIO_FROM:'fixture',UPLOAD_DIR:'/var/data/uploads',FINANCE_RECEIPT_DIR:'/var/data/receipts',SMTP_HOST:'smtp.example.com',SMTP_FROM:'sender@example.com'};
test('deployment preflight catches missing secrets and local-only URLs without disclosing values',()=>{
 assert.deepEqual(deploymentIssues(valid),{errors:[],warnings:[]});
 for(const field of ['NODE_ENV','MYSQL_DATABASE_URL','JWT_SECRET','SALES_PII_KEY','PUBLIC_APP_URL','CLIENT_URL','ADMIN_EMAIL','ADMIN_PASSWORD','TWILIO_AUTH_TOKEN'])assert.ok(deploymentIssues({...valid,[field]:''}).errors.length,field);
 for(const origin of ['http://app.example.com','https://localhost','https://192.168.0.1','https://app.example.com/start','https://user:pass@app.example.com'])assert.ok(deploymentIssues({...valid,PUBLIC_APP_URL:origin}).errors.length,origin);
 const issue=deploymentIssues({...valid,JWT_SECRET:'private-short-value'});assert.ok(!JSON.stringify(issue).includes('private-short-value'));
 assert.ok(deploymentIssues({...valid,UPLOAD_DIR:''}).warnings.length);
});
test('production serves built React deep links while preserving API and missing-file 404s',async()=>{
 const app=express();app.get('/api/health',(_req,res)=>res.json({status:'ok'}));
 serveProductionClient(app,{enabled:true,directory:fileURLToPath(new URL('../../client/dist/',import.meta.url))});app.use((_req,res)=>res.status(404).json({message:'Not found'}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 try{const base='http://127.0.0.1:'+server.address().port;
 for(const path of ['/','/hr/payroll','/admin/customers','/sales/payments','/engineer']){const response=await fetch(base+path);assert.equal(response.status,200,path);assert.match(response.headers.get('content-type'),/text\/html/);assert.equal(response.headers.get('cache-control'),'no-cache');}
 for(const path of ['/api/missing','/uploads/missing.jpg','/assets/missing.js'])assert.equal((await fetch(base+path)).status,404,path);
 const sw=await fetch(base+'/sw.js');assert.equal(sw.status,200);assert.equal(sw.headers.get('cache-control'),'no-cache');
 assert.deepEqual(await (await fetch(base+'/api/health')).json(),{status:'ok'});
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('missing client build fails before the production app starts accepting traffic',()=>{
 assert.throws(()=>serveProductionClient(express(),{enabled:true,directory:'missing-deployment-build-fixture'}),/production build is missing/);
 assert.doesNotThrow(()=>serveProductionClient(express(),{enabled:false,directory:'missing-deployment-build-fixture'}));
});
