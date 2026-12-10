import test from 'node:test';
import assert from 'node:assert/strict';
import { signInForInstallation, openInstallationSession } from '../../client/src/engineer-installation-login.js';

test('an existing session opens installation without submitting login credentials', async () => {
  const calls = [], lookup = { machine: { status: 'generated' }, linkedCustomer: { name: 'Workshop' } };
  const result = await openInstallationSession(async (path, options) => {
    calls.push({ path, options });
    return path.includes('/lookup/') ? lookup : {};
  }, 'existing-session', 'CURRENT');
  assert.equal(result, lookup);
  assert.deepEqual(calls.map(c => c.path), ['/machines/lookup/CURRENT', '/engineer/installation/start']);
  for (const call of calls) assert.equal(call.options.headers.Authorization, 'Bearer existing-session');
  assert.deepEqual(JSON.parse(calls[1].options.body), { machineCode: 'CURRENT' });
});

test('session validation or assignment rejection prevents opening the form', async () => {
  for (const status of [401, 403]) {
    const error = Object.assign(new Error('Rejected'), { status });
    await assert.rejects(openInstallationSession(async path => {
      if (status === 403 && path.includes('/lookup/')) return { machine: { status: 'generated' } };
      throw error;
    }, 'session', 'CURRENT'), e => e === error);
  }
  await assert.rejects(openInstallationSession(async () => ({ machine: { status: 'installed' } }), 'session', 'CURRENT'), /already recorded/);
});

test('valid engineer can recover from a deleted machine link', async () => {
  const session = { token: 'engineer-session', user: { role: 'engineer' } };
  const calls = [];
  const result = await signInForInstallation(async (path, options) => {
    calls.push({ path, options });
    if (calls.length === 1) return session;
    throw Object.assign(new Error('Machine not found.'), { status: 404 });
  }, { mobile: '9000000001', password: 'fixture' }, 'DELETED');
  assert.deepEqual(result, { session, lookup: null });
  assert.equal(calls[1].options.headers.Authorization, 'Bearer engineer-session');
});

test('existing machine keeps the installation lookup', async () => {
  const session = { token: 'engineer-session' }, lookup = { machine: { machineCode: 'CURRENT' } };
  const result = await signInForInstallation(async path => path.includes('/login') ? session : lookup, {}, 'CURRENT');
  assert.deepEqual(result, { session, lookup });
});

test('a valid engineer signs in even when the scanned installation belongs to another engineer', async () => {
  const session = { token: 'engineer-session', user: { role: 'engineer' } };
  const result = await signInForInstallation(async path => {
    if (path.includes('/login')) return session;
    throw Object.assign(new Error('Assigned elsewhere'), { status: 403, code: 'INSTALLATION_ASSIGNED_ELSEWHERE' });
  }, {}, 'OTHER');
  assert.deepEqual(result, { session, lookup: null, reason: 'INSTALLATION_ASSIGNED_ELSEWHERE' });
});

test('invalid credentials and lookup authorization/server errors do not recover', async () => {
  for (const status of [401, 403, 500]) {
    const error = Object.assign(new Error('Rejected'), { status });
    await assert.rejects(signInForInstallation(async path => {
      if (path.includes('/login')) return { token: 'session' };
      throw error;
    }, {}, 'CURRENT'), e => e === error);
  }
  let calls = 0;
  await assert.rejects(signInForInstallation(async () => {
    calls++;
    throw Object.assign(new Error('Invalid credentials'), { status: 401 });
  }, {}, 'DELETED'));
  assert.equal(calls, 1);
});
