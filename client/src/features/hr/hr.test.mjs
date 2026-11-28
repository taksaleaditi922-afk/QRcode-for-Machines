import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import Module,{createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{StaticRouter}=require('react-router-dom/server'),{Routes,Route}=require('react-router-dom');
async function component(file){
 const entry=fileURLToPath(new URL(file,import.meta.url));
 const result=await build({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['react','react-dom','react-router-dom','lucide-react'],loader:{'.css':'empty'},logLevel:'silent'});
 const filename=resolve(dirname(entry),'hr-render-test.cjs'),compiled=new Module(filename);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(dirname(filename));compiled._compile(result.outputFiles[0].text,filename);return compiled.exports;
}
const {default:HrRoutes}=await component('./HrRoutes.jsx'),{default:HrSidebar}=await component('./HrSidebar.jsx'),{hrPages}=await component('./hr-pages.js');
const render=(node,path)=>renderToStaticMarkup(React.createElement(StaticRouter,{location:path},node));
function registered(role){return React.createElement(Routes,null,React.createElement(Route,{path:'/hr/*',element:React.createElement(HrRoutes,{role})}));}
test('all nine direct HR routes resolve through the existing layout route shape',()=>{
 assert.equal(hrPages.length,9);
 for(const page of hrPages){const html=render(registered('admin'),'/hr/'+page.slug);assert.ok(html.includes(page.title.replaceAll('&','&amp;')),page.slug);assert.ok(html.includes('Coming soon'),page.slug);assert.ok(!html.includes('Existing not-found fallback'),page.slug);}
});
test('HR navigation and placeholder content are admin-only',()=>{
 for(const role of ['service','sales','engineer',undefined]){
  assert.equal(render(React.createElement(HrSidebar,{role}),'/hr/payroll'),'');
  assert.ok(!render(registered(role),'/hr/payroll').includes('Coming soon'));
 }
 const html=render(React.createElement(HrSidebar,{role:'admin'}),'/hr/payroll');
 assert.ok(html.includes('aria-expanded="true"'));assert.ok(html.includes('aria-current="page"'));
 for(const page of hrPages)assert.ok(html.includes('href="/hr/'+page.slug+'"'));
 for(const duplicate of ['/hr/attendance','/hr/shifts','/hr/leaves','/hr/staff','/hr/attendance-reports'])assert.ok(!hrPages.some(page=>'/hr/'+page.slug===duplicate));
});
test('unsupported attendance modes and liveness stay disabled; backend files register nothing',()=>{
 const modes=render(registered('admin'),'/hr/attendance-modes');
 for(const name of ['QR code attendance','AI Face Recognition','Biometric Devices','Attendance Kiosk'])assert.ok(modes.includes(name+': Disabled'));
 assert.ok(render(registered('admin'),'/hr/security').includes('Liveness Detection: Disabled'));
 for(const folder of ['routes','controllers','models']){
  const stub=readFileSync(new URL('../../../../server/src/'+folder+'/hr/index.js',import.meta.url),'utf8');
  assert.ok(!/Router\(|mongoose|app\.use|model\(/.test(stub));
 }
});

test('HR connections target existing pages and explain attendance-tab destinations',()=>{
 const existing=new Set(['/admin/attendance','/admin/service/team','/admin/expenses','/admin/sales/settings','/admin/service/visits','/admin/service/qr-codes','/admin/service/tickets']);
 for(const page of hrPages)for(const link of page.links||[]){assert.ok(existing.has(link.to),page.slug+': '+link.to);assert.ok(link.hint);}
 const overview=render(registered('admin'),'/hr/overview');
 for(const text of ['Shifts &amp; breaks','Leave requests &amp; holidays','Approvals &amp; leave','Team members','Expense approvals'])assert.ok(overview.includes(text),text);
 assert.ok(render(registered('admin'),'/hr/security').includes('Employee punch location'));
 assert.ok(render(registered('admin'),'/hr/salary-reports').includes('export CSV or XLSX'));
});
