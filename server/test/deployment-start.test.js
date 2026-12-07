import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import { createMySqlFixture } from './mysql-fixture.js';
test('real production startup serves React, API, login and shared QR on a single port',{timeout:120000},async()=>{
 const database=await createMySqlFixture(),fixture=await mkdtemp(join(tmpdir(),'qr-deploy-'));let child;
 try{
 const reservation=await new Promise(resolve=>{const server=createServer();server.listen(0,'127.0.0.1',()=>resolve(server));}),port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const root=fileURLToPath(new URL('../../',import.meta.url));
 child=spawn(process.execPath,['server/src/index.js'],{cwd:root,env:{...process.env,NODE_ENV:'production',PORT:String(port),MYSQL_DATABASE_URL:database.uri,JWT_SECRET:'production-test-secret-'.repeat(3),SALES_PII_KEY:'a'.repeat(64),ADMIN_EMAIL:'production-smoke@test.invalid',ADMIN_PASSWORD:'ProductionFixture123!',PUBLIC_APP_URL:'https://app.example.com',CLIENT_URL:'https://app.example.com',UPLOAD_DIR:join(fixture,'uploads'),FINANCE_RECEIPT_DIR:join(fixture,'receipts'),SMTP_HOST:'',TWILIO_ACCOUNT_SID:'',TWILIO_AUTH_TOKEN:'',TWILIO_FROM:'',MSG91_AUTH_KEY:'',MSG91_TEMPLATE_ID:''},stdio:['ignore','pipe','pipe']});
 let logs='';child.stdout.on('data',data=>{logs+=data;});child.stderr.on('data',data=>{logs+=data;});
 const base='http://127.0.0.1:'+port;let ready=false;
 for(let attempt=0;attempt<160;attempt++){if(child.exitCode!==null)throw new Error('Production server exited: '+logs);try{const response=await fetch(base+'/api/health',{signal:AbortSignal.timeout(1000)});if(response.ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,250));}
 assert.ok(ready,'Production server did not become ready: '+logs);
 assert.deepEqual(await (await fetch(base+'/api/health')).json(),{status:'ok',database:'connected'});
 for(const path of ['/hr/payroll','/admin/customers','/sales/payments']){const response=await fetch(base+path);assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/text\/html/);}
 const html=await (await fetch(base+'/')).text(),asset=html.match(/src="([^\"]+\/assets\/[^\"]+\.js)"/)?.[1]||html.match(/src="(\/assets\/[^\"]+\.js)"/)?.[1];assert.ok(asset);const resource=await fetch(base+asset);assert.equal(resource.status,200);assert.match(resource.headers.get('cache-control'),/immutable/);
 const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'production-smoke@test.invalid',password:'ProductionFixture123!'})});assert.equal(login.status,200);const token=(await login.json()).token;assert.ok(token);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1cAAAAASUVORK5CYII=','base64'),form=new FormData();form.append('file',new Blob([png],{type:'image/png'}),'fixture.png');
 const upload=await fetch(base+'/api/uploads',{method:'POST',headers:{Authorization:'Bearer '+token},body:form});assert.equal(upload.status,201);const photo=await upload.json();assert.ok(photo.url.startsWith('/uploads/'));assert.deepEqual(await readFile(join(fixture,'uploads',photo.filename)),png);assert.equal((await fetch(base+photo.url)).status,200);

 const invalid=await fetch(base+'/api/service-reports?from=invalid',{headers:{Authorization:'Bearer '+token}});assert.equal(invalid.status,422);assert.match((await invalid.json()).message,/valid YYYY-MM-DD/);
 const qr=await (await fetch(base+'/api/company/qr')).json();assert.equal(qr.url,'https://app.example.com/start');
 assert.equal((await fetch(base+'/api/not-a-real-route')).status,404);assert.equal((await fetch(base+'/uploads/not-a-real-file.jpg')).status,404);
 }finally{
 if(child&&child.exitCode===null){child.kill();await new Promise(resolve=>{child.once('exit',resolve);setTimeout(resolve,5000).unref();});}
 await database.stop();assert.equal(dirname(fixture),tmpdir());assert.ok(basename(fixture).startsWith('qr-deploy-'));await rm(fixture,{recursive:true,force:true});
 }
});
