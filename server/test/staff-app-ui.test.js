import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const React = require('react'); const { renderToStaticMarkup } = require('react-dom/server'); const { StaticRouter } = require('react-router-dom/server');
const result = await build({ entryPoints: [fileURLToPath(new URL('../../client/src/FieldAppShell.jsx', import.meta.url))], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', external: ['react', 'react-dom', 'react-router-dom', 'lucide-react'], loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' }, logLevel: 'silent' });
const filename = resolve(dirname(fileURLToPath(import.meta.url)), '../../client/src/staff-shell-test.cjs'); const compiled = new Module(filename); compiled.filename = filename; compiled.paths = Module._nodeModulePaths(dirname(filename)); compiled._compile(result.outputFiles[0].text, filename);
const FieldAppShell = compiled.exports.default;
const render = (props, location) => renderToStaticMarkup(React.createElement(StaticRouter, { location }, React.createElement(FieldAppShell, props, React.createElement('section', null, 'Staff content'))));
test('sales app keeps its destinations and marks the current expense screen', () => {
  const html = render({ role: 'sales', active: 'expenses', user: { name: 'Sales One' }, onLogout() {} }, '/sales/expenses');
  assert.ok(html.includes('Sales app navigation')); assert.ok(html.includes('href="/sales/quotations"')); assert.ok(html.includes('href="/sales/payments"')); assert.ok(html.includes('href="/sales/nearby"')); assert.ok(html.includes('href="/sales/expenses"')); assert.ok(html.includes('aria-current="page"')); assert.ok(html.includes('class="staff-nav-item active"')); assert.ok(!html.includes('/admin')); assert.ok(!html.includes('/engineer')); assert.ok(!html.includes('You’re offline'));
});
test('engineer app keeps assignments and expenses without customer or nearby navigation', () => {
  const html = render({ role: 'engineer', active: 'jobs', user: { name: 'Engineer One' }, onLogout() {} }, '/engineer');
  assert.ok(html.includes('aria-label="Open engineer menu"')); assert.ok(html.includes('aria-expanded="false"')); assert.ok(!html.includes('staff-bottom-nav')); assert.ok(!html.includes('href="/engineer/customers"')); assert.ok(!html.includes('href="/engineer/nearby"')); assert.ok(!html.includes('/sales')); assert.ok(html.includes('aria-label="Sign out"')); assert.ok(html.includes('Staff content'));
});
test('engineer login hides authenticated bottom navigation and sign-out', () => {
  const html = render({ role: 'engineer', hideNavigation: true }, '/engineer');
  assert.ok(html.includes('VR1 ENGINEER APP')); assert.ok(!html.includes('staff-bottom-nav')); assert.ok(!html.includes('aria-label="Sign out"'));
});
