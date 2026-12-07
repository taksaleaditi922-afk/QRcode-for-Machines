import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import router from '../src/routes.js';
import fieldRouter from '../src/field-routes.js';
import { config } from '../src/config.js';
import { User } from '../src/models.js';
test('only current admins can change team passwords; old credentials fail and passwords remain hashed', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture(); let server;
  try {
    await connectMySql(database.uri);
    const original = 'OriginalPassword123!'; const replacement = 'ReplacementPassword456!';
    const hash = await User.hashPassword(original);
    const admin = await User.create({ name: 'Admin', email: 'admin@password.invalid', role: 'admin', passwordHash: hash });
    const sales = await User.create({ name: 'Sales', email: 'sales@password.invalid', role: 'sales', passwordHash: hash });
    const service = await User.create({ name: 'Service', email: 'service@password.invalid', role: 'service', passwordHash: hash });
    const app = express(); app.use(express.json()); app.use(fieldRouter); app.use(router); app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    async function call(actor, path, method, body) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${jwt.sign({ id: actor.id, role: actor.role }, config.jwtSecret)}` } : {}) }, body: JSON.stringify(body) });
      return { status: response.status, body: await response.json() };
    }
    const path = `/users/${sales.id}/password`;
    assert.equal((await call(null, path, 'PATCH', { password: replacement })).status, 401);
    assert.equal((await call(service, path, 'PATCH', { password: replacement })).status, 403);
    assert.equal((await call(sales, path, 'PATCH', { password: replacement })).status, 403);
    for (const [choice, department] of [['it', 'IT'], ['purchase', 'Purchase']]) {
      const created = await call(admin, '/users', 'POST', { name: department + ' colleague', email: choice + '@departments.invalid', password: original, role: choice });
      assert.equal(created.status, 201); assert.equal(created.body.user.department, department); assert.equal(created.body.user.role, 'service');
      const stored = await User.findById(created.body.user.id); assert.equal(stored.department, department); assert.equal(stored.role, 'service');
      const listed = await call(admin, '/users', 'GET'); assert.equal(listed.body.items.find(person => person._id === stored.id).department, department);
      assert.equal((await call(null, '/auth/login', 'POST', { email: stored.email, password: original })).status, 200);
      assert.equal((await call(stored, '/users', 'POST', { name: 'Denied', email: 'denied@departments.invalid', password: original, role: 'admin' })).status, 403);
    }
    for (const password of ['short', 'x'.repeat(73), '界'.repeat(30), undefined, 123456789012]) assert.equal((await call(admin, path, 'PATCH', { password })).status, 422);
    assert.equal((await User.findById(sales.id)).passwordHash, hash);
    assert.equal((await call(admin, '/users/not-an-id/password', 'PATCH', { password: replacement })).status, 422);
    assert.equal((await call(admin, `/users/${new mongoose.Types.ObjectId()}/password`, 'PATCH', { password: replacement })).status, 404);
    for (const user of [sales, service, admin]) {
      const result = await call(admin, `/users/${user.id}/password`, 'PATCH', { password: replacement }); assert.equal(result.status, 200); assert.deepEqual(Object.keys(result.body), ['message']);
      const updated = await User.findById(user.id); assert.notEqual(updated.passwordHash, replacement); assert.notEqual(updated.passwordHash, hash); assert.equal(await updated.comparePassword(original), false); assert.equal(await updated.comparePassword(replacement), true);
      const loginPath = user.role === 'sales' ? '/auth/sales/login' : '/auth/login';
      assert.equal((await call(null, loginPath, 'POST', { email: user.email, password: original })).status, 401);
      assert.equal((await call(null, loginPath, 'POST', { email: user.email, password: replacement })).status, 200);
    }
    await User.updateOne({ _id: admin.id }, { role: 'service' });
    assert.equal((await call(admin, path, 'PATCH', { password: 'AnotherPassword789!' })).status, 403);
  } finally { if (server) await new Promise(resolve => server.close(resolve)); await disconnectMySql(); await database.stop(); }
});
