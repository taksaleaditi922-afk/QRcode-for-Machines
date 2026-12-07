import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createScanRouter } from '../src/qr/qr-scan-routes.js';
import bcrypt from 'bcryptjs';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import { Customer, Machine, OtpChallenge } from '../src/models.js';

test('production without SMS configuration returns unavailable without claiming a code was sent', async () => {
  const previous = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
  let server, generated = 0;
  try {
    const app = express(); app.use(express.json()); app.use(createScanRouter({ deliveryConfigured: () => false, createChallenge: async () => { generated++; return {}; } }));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const response = await fetch(`http://127.0.0.1:${server.address().port}/otp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'CODE001', mobile: '9000000001', legacy: true }) });
    assert.equal(response.status, 503); const body = await response.json(); assert.match(body.message, /not configured/i); assert.equal(body.developmentCode, undefined); assert.equal(generated, 0);
  } finally { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; if (server) await new Promise(resolve => server.close(resolve)); }
});

test('development codes stay visible on resends and only the newest code verifies', { timeout: 120000 }, async () => {
  const previous = process.env.NODE_ENV; process.env.NODE_ENV = 'development';
  const database = await createMySqlFixture(); let server, generated = 0;
  try {
    await connectMySql(database.uri);
    const machine = await Machine.create({ machineCode: 'DEVCODE001', status: 'registered' });
    await Customer.create({ name: 'Local customer', mobile: '9000000011', machine: machine._id, serialNumber: 'DEV-1' });
    const app = express(); app.use(express.json());
    app.use(createScanRouter({ deliveryConfigured: () => false, createChallenge: async (mobile, purpose) => {
      const code = ++generated === 1 ? '123456' : '654321';
      await OtpChallenge.deleteMany({ mobile, purpose });
      await OtpChallenge.create({ mobile, purpose, codeHash: await bcrypt.hash(code, 4), expiresAt: new Date(Date.now() + 300000) });
      return { developmentCode: code };
    } }));
    app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const call = async (path, body) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json(), cache: r.headers.get('cache-control') }; };
    const body = { code: machine.machineCode, mobile: '9000000011', legacy: true };
    const first = await call('/otp', body); assert.equal(first.status, 200); assert.equal(first.body.developmentCode, '123456'); assert.equal(first.cache, 'no-store');
    const resent = await call('/otp', body); assert.equal(resent.body.developmentCode, '654321'); assert.equal(generated, 2);
    const previewBody = { ...body, mobile: '9000000099' };
    const mismatch = await call('/otp', previewBody); assert.match(mismatch.body.developmentCode, /^\d{6}$/); assert.equal(mismatch.body.previewOnly, true); assert.match(mismatch.body.message, /Local UI testing only/);
    const previewVerification = await call('/verify', { ...previewBody, otp: mismatch.body.developmentCode }); assert.equal(previewVerification.status, 200); assert.equal(previewVerification.body.previewOnly, true); assert.equal(previewVerification.body.token, undefined);
    assert.equal((await call('/verify', { ...previewBody, otp: mismatch.body.developmentCode })).status, 401);
    process.env.NODE_ENV = 'production'; assert.equal((await call('/otp', previewBody)).status, 503); assert.equal((await call('/verify', { ...previewBody, otp: mismatch.body.developmentCode })).status, 401); process.env.NODE_ENV = 'development';
    assert.equal((await call('/verify', { ...body, otp: '123456' })).status, 401);
    assert.equal((await call('/verify', { ...body, otp: '654321' })).status, 200);
    assert.equal((await call('/verify', { ...body, otp: '654321' })).status, 401);
  } finally { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; if (server) await new Promise(resolve => server.close(resolve)); await disconnectMySql(); await database.stop(); }
});
