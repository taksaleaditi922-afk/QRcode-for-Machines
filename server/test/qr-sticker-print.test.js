import test from 'node:test';
import assert from 'node:assert/strict';
import {stickerPrintHtml} from '../../client/src/qr-sticker-print.js';
const data={image:'data:image/png;base64,YWJj',companyName:'Company & Machines <Test>'};
test('sticker sheets print the exact quantity with twelve labels per page',()=>{
 for(const quantity of [1,12,13,24,500]){
  const html=stickerPrintHtml(data,quantity);
  assert.equal((html.match(/class="sticker"/g)||[]).length,quantity);
  assert.equal((html.match(/class="sheet"/g)||[]).length,Math.ceil(quantity/12));
  assert.ok(html.includes('Company &amp; Machines &lt;Test&gt;'));
 }
 for(const quantity of [0,-1,1.5,501,NaN,'2'])assert.throws(()=>stickerPrintHtml(data,quantity));
 assert.throws(()=>stickerPrintHtml({...data,image:'javascript:alert(1)'},1));
});
