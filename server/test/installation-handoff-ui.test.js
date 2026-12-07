import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import Module,{createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {groupInstallationMachines} from '../../client/src/installation-groups.js';
const require=createRequire(import.meta.url),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{StaticRouter}=require('react-router-dom/server');
const entry=fileURLToPath(new URL('../../client/src/OrderHandoffs.jsx',import.meta.url)),result=await build({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['react','react-dom','react-router-dom'],loader:{'.css':'empty'},define:{'import.meta.env':'{}'},logLevel:'silent'});
const filename=resolve(dirname(entry),'handoff-render-test.cjs'),compiled=new Module(filename);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(dirname(filename));compiled._compile(result.outputFiles[0].text,filename);
const order={_id:'order-one',number:'SO-1',quotation:{_id:'quote-one',number:'VR1-1'},customer:{name:'Workshop one',address:'Thane'},status:'Awaiting installation',machines:[{_id:'machine-one',machineCode:'MACHINE1',productType:'Workshop lift',status:'generated',installationStatus:'Unassigned'}]};
const render=(orders,path='/admin/sales/orders')=>renderToStaticMarkup(React.createElement(StaticRouter,{location:path},React.createElement(compiled.exports.default,{orders,token:'fixture'})));
test('handoff shows engineer assignment controls and a specific-quotation destination',()=>{
 const other={...order,_id:'order-two',quotation:{_id:'quote-two',number:'VR1-2'},customer:{name:'Workshop two'},machines:[]};
 const html=render([order,other],'/admin/sales/orders?quotation=quote-one');
 for(const text of ['Workshop one','Installation engineer','Choose engineer','Assign engineer','View all orders'])assert.ok(html.includes(text),text);
 assert.ok(!html.includes('Workshop two'));assert.ok(html.includes('<form'));
});
test('assigned orders stay visible while completed machines have no reassignment form',()=>{
 const assigned={...order,machines:[{...order.machines[0],assignedEngineer:{_id:'engineer',name:'Installer'},installationStatus:'Assigned'}]};
 const html=render([assigned]);assert.ok(html.includes('Installer'));assert.ok(html.includes('Reassign engineer'));
 const completed=render([{...assigned,machines:[{...assigned.machines[0],status:'installed',installationStatus:'Installed'}]}]);assert.ok(completed.includes('Installation completed'));assert.ok(!completed.includes('<form'));
 assert.ok(render([]).includes('Create an order from a saved quotation'));
});
test('identical machines share one counted handoff while different models stay separate',()=>{
 const first={...order.machines[0],machineCode:'MACHINE1',productType:'Wheel Aligner',model:'2026'};
 const second={...first,_id:'machine-two',machineCode:'MACHINE2'};
 const otherModel={...first,_id:'machine-three',machineCode:'MACHINE3',model:'2027'};
 const html=render([{...order,machines:[first,second,otherModel]}]);
 assert.equal((html.match(/class="handoff-machine"/g)||[]).length,2);
 assert.ok(html.includes('2 machines'));
 assert.ok(html.includes('2026'));
 assert.ok(html.includes('2027'));
 assert.ok(!html.includes('MACHINE1'));
 assert.ok(!html.includes('MACHINE2'));
});
test('assignment groups distinguish order and customer while combining matching models',()=>{
 const machine={productType:'Wheel Aligner',model:'2026',orderId:'order-one',customer:{_id:'customer-one'}};
 const groups=groupInstallationMachines([machine,{...machine,_id:'two'},{...machine,orderId:'order-two'},{...machine,customer:{_id:'customer-two'}}],item=>`${item.orderId}|${item.customer._id}`);
 assert.deepEqual(groups.map(group=>group.machines.length),[2,1,1]);
});
