import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const React = require('react'); const { renderToStaticMarkup } = require('react-dom/server');
const result = await build({ entryPoints: [fileURLToPath(new URL('../../client/src/FinanceWorkspace.jsx', import.meta.url))], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', external: ['react', 'react-dom', 'lucide-react'], loader: { '.css': 'empty' }, define: { 'import.meta.env.VITE_API_URL': '""' }, logLevel: 'silent' });
const filename = resolve(dirname(fileURLToPath(import.meta.url)), '../../client/src/finance-ui-test.cjs'); const compiled = new Module(filename); compiled.filename = filename; compiled.paths = Module._nodeModulePaths(dirname(filename)); compiled._compile(result.outputFiles[0].text, filename);
const { ClaimCard, AdvanceCard } = compiled.exports;
const claim = { _id: 'one', category: 'Travel', date: '2026-10-31', amount: 100000, from: 'Dadar', to: 'Pune', purpose: 'Customer visit', customerName: 'Workshop', status: 'Pending', receipts: ['bill'] };
const renderClaim = admin => renderToStaticMarkup(React.createElement(ClaimCard, { claim, admin, busy: false, advanceName: 'Pune', mutate() {}, openReceipt() {} }));
test('staff claim view shows evidence without approval controls', () => {
  const html = renderClaim(false); assert.ok(html.includes('Bill 1')); assert.ok(html.includes('Customer visit')); assert.ok(!html.includes('>Approve</button>')); assert.ok(!html.includes('>Deny</button>')); assert.ok(!html.includes('Approved amount (INR)'));
});
test('admin claim view includes approve/reject amount and notes', () => {
  const html = renderClaim(true); assert.ok(html.includes('>Approve</button>')); assert.ok(html.includes('>Deny</button>')); assert.ok(html.includes('Approved amount (INR)')); assert.ok(html.includes('Reason (required for partial approval or denial)'));
});
test('staff settlement view shows reminder and balance without cash-return controls', () => {
  const html = renderToStaticMarkup(React.createElement(AdvanceCard, { advance: { _id: 'one', destination: 'Pune', purpose: 'Visit', date: '2026-10-01', dueDate: '2026-10-05', amount: 100000, approved: 50000, returned: 0, outstanding: 50000, excess: 0, pending: 1, status: 'Overdue', lastRemindedAt: '2026-10-30T12:00:00Z', returns: [] }, claims: [claim], admin: false, busy: false, mutate() {}, openReceipt() {} }));
  assert.ok(html.includes('Outstanding')); assert.ok(html.includes('Settlement reminder')); assert.ok(html.includes('Linked vouchers')); assert.ok(!html.includes('Record cash return')); assert.ok(!html.includes('Send in-app settlement reminder'));
});
