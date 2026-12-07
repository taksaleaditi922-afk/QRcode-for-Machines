import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import { ensureSystemAdmin } from '../src/system-admin.js';
import { User } from '../src/models.js';
import { config } from '../src/config.js';
import attendanceRouter from '../src/attendance-routes.js';
import router from '../src/routes.js';

test('one default system administrator is bootstrapped, reusable and protected from deletion', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture(); let server;
  try {
    await connectMySql(database.uri);
    const settings = { email: 'system@test.invalid', password: 'DefaultSystemPassword123!', name: 'System Administrator', production: false };
    const system = await ensureSystemAdmin(settings); assert.equal(system.role, 'admin'); assert.equal(system.systemAdmin, true); assert.equal(await system.comparePassword(settings.password), true); assert.notEqual(system.passwordHash, settings.password);
    const hash = system.passwordHash;
    const repeat = await ensureSystemAdmin({ ...settings, email: 'another@test.invalid', password: 'AnotherPassword123!' }); assert.equal(repeat.id, system.id); assert.equal(repeat.passwordHash, hash); assert.equal(await User.countDocuments({ systemAdmin: true }), 1);
    await assert.rejects(User.create({ name: 'Duplicate', email: 'duplicate@test.invalid', role: 'admin', systemAdmin: true, passwordHash: hash }), error => error.code === 11000);
    const other = await User.create({ name: 'Other admin', email: 'other@test.invalid', role: 'admin', passwordHash: hash });
    const app = express(); app.use(express.json()); app.use('/attendance', attendanceRouter); app.use(router); app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const token = jwt.sign({ id: other.id, role: 'admin' }, config.jwtSecret);
    const removed = await fetch(`http://127.0.0.1:${server.address().port}/attendance/employees/admin/${system.id}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } }); assert.equal(removed.status, 409); assert.equal((await User.findById(system.id)).active, true);
    const login = await fetch(`http://127.0.0.1:${server.address().port}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: settings.email, password: settings.password }) }); assert.equal(login.status, 200); assert.equal((await login.json()).user.role, 'admin');
    await User.deleteMany({});
    const existing = await User.create({ name: 'Existing admin', email: settings.email, role: 'admin', passwordHash: hash });
    const adopted = await ensureSystemAdmin({ ...settings, password: 'DoNotResetThis123!' }); assert.equal(adopted.id, existing.id); assert.equal(adopted.passwordHash, hash);
    await User.deleteMany({});
    await assert.rejects(ensureSystemAdmin({ email: settings.email, password: '', production: true }), /ADMIN_PASSWORD/); assert.equal(await User.countDocuments(), 0);
    await User.create({ name: 'Sales', email: settings.email, role: 'sales', passwordHash: hash });
    await assert.rejects(ensureSystemAdmin(settings), /active administrator/); assert.equal((await User.findOne({ email: settings.email })).role, 'sales');
  } finally { if (server) await new Promise(resolve => server.close(resolve)); await disconnectMySql(); await database.stop(); }
});
