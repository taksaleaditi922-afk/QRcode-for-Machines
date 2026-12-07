import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const require=createRequire(import.meta.url), React=require('react'), {renderToStaticMarkup}=require('react-dom/server');
const entry=fileURLToPath(new URL('../../client/src/EngineerServiceReport.jsx',import.meta.url));
const result=await build({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['react','react-dom'],logLevel:'silent'});
const filename=resolve(dirname(entry),'report-render-test.cjs'), compiled=new Module(filename);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(dirname(filename));compiled._compile(result.outputFiles[0].text,filename);
test('service report asks only for service work, with no repeated onboarding or attendance fields',()=>{
 const html=renderToStaticMarkup(React.createElement(compiled.exports.default,{busy:false,onSubmit:()=>{}}));
 for(const label of ['Diagnosis / fault found','Work carried out','Parts used','Service outcome','Save service report']) assert.ok(html.includes(label),label);
 for(const label of ['Training recipient','Owner name','Manager name','Mechanic name','Capture GPS','Attendance','type="file"']) assert.ok(!html.includes(label),label);
});
