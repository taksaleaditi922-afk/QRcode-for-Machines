import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import Module,{createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
const require=createRequire(import.meta.url),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{StaticRouter}=require('react-router-dom/server');
const entry=fileURLToPath(new URL('../../client/src/components/MobileAdminNav.jsx',import.meta.url)),result=await build({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['react','react-dom','react-router-dom','lucide-react'],logLevel:'silent'});
const filename=resolve(dirname(entry),'mobile-nav-test.cjs'),compiled=new Module(filename);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(dirname(filename));compiled._compile(result.outputFiles[0].text,filename);
const render=(role,path,drawerOpen=false)=>renderToStaticMarkup(React.createElement(StaticRouter,{location:path},React.createElement(compiled.exports.default,{role,drawerOpen,onOpen(){},onClose(){}})));
test('mobile admin navigation exposes existing workflows and correctly marks the active route',()=>{
 const home=render('admin','/admin');
 for(const url of ['/admin','/admin/customers','/admin/service','/hr'])assert.ok(home.includes('href="'+url+'"'));
 assert.ok(home.includes('aria-label="Mobile workspace navigation"'));assert.ok(home.includes('aria-controls="workspace-navigation"'));assert.ok(home.includes('aria-expanded="false"'));
 const active=render('admin','/hr/security').match(/<a[^>]*href="\/hr"[^>]*>/)?.[0];assert.ok(active?.includes('mobile-admin-link active'));
 assert.ok(render('admin','/admin',true).includes('aria-expanded="true"'));
 assert.ok(!render('service','/admin/service').includes('href="/hr"'));
});
test('responsive layer scopes mobile shell behavior and preserves accessible scaling and print output',()=>{
 const css=readFileSync(new URL('../../client/src/responsive.css',import.meta.url),'utf8'),root=postcss.parse(css),rules=[];
 root.walkAtRules('media',rule=>rules.push(rule.params));
 for(const media of ['(max-width:1024px)','(max-width:760px)','(max-width:360px)','(prefers-reduced-motion:reduce)','print'])assert.ok(rules.includes(media));
 assert.ok(css.includes('env(safe-area-inset-bottom)'));assert.ok(css.includes('100dvh'));assert.ok(!css.includes('overflow-x:hidden'));
 const html=readFileSync(new URL('../../client/index.html',import.meta.url),'utf8');assert.ok(!html.includes('user-scalable=no'));assert.ok(!html.includes('maximum-scale=1'));
 const manifest=JSON.parse(readFileSync(new URL('../../client/public/manifest.webmanifest',import.meta.url),'utf8'));assert.equal(manifest.display,'standalone');
});
