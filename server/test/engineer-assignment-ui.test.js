import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { StaticRouter } = require('react-router-dom/server');
const entry = fileURLToPath(new URL('../../client/src/EngineerAssignments.jsx', import.meta.url));
const result = await build({
  entryPoints: [entry],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react-router-dom'],
  loader: { '.css': 'empty' },
  define: { 'import.meta.env': '{}' },
  logLevel: 'silent'
});
const filename = resolve(dirname(entry), 'engineer-assignment-render-test.cjs');
const compiled = new Module(filename);
compiled.filename = filename;
compiled.paths = Module._nodeModulePaths(dirname(filename));
compiled._compile(result.outputFiles[0].text, filename);

function render(items) {
  const Component = compiled.exports.default;
  const SeededComponent = props => {
    const originalUseState = React.useState;
    let index = 0;
    const initialStates = [items, false, '', ''];
    React.useState = initial => [initialStates[index++] ?? initial, () => {}];
    try {
      return Component(props);
    } finally {
      React.useState = originalUseState;
    }
  };
  return renderToStaticMarkup(React.createElement(
    StaticRouter,
    { location: '/engineer/assignments' },
    React.createElement(SeededComponent, { token: 'fixture' })
  ));
}

test('engineer queue groups identical machines and omits QR identifiers', () => {
  const first = {
    _id: 'machine-one',
    machineCode: 'PRIVATE-CODE-1',
    orderId: 'order-one',
    orderNumber: 'SO-1',
    quotation: { number: 'VR1-1' },
    customer: { _id: 'customer-one', name: 'Workshop one', address: 'Thane' },
    productType: 'Wheel Aligner',
    model: '2026',
    installationStatus: 'Assigned'
  };
  const html = render([first, { ...first, _id: 'machine-two', machineCode: 'PRIVATE-CODE-2' }]);

  assert.equal((html.match(/class="panel engineer-assignment-card"/g) || []).length, 1);
  assert.ok(html.includes('2 machines'));
  assert.ok(html.includes('Wheel Aligner - 2026'));
  assert.ok(html.includes('Start installation'));
  assert.ok(!html.includes('PRIVATE-CODE'));
  assert.ok(!html.includes('QR:'));
  assert.ok(!html.includes('/api/qr/'));
});
