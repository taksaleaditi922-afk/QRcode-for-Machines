import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import router from '../src/routes.js';
import assignmentRouter from '../src/installation-assignment-routes.js';
import { config } from '../src/config.js';
import { Customer, Machine, Ticket, User, Engineer, EngineerNotification } from '../src/models.js';
import { QrCode } from '../src/qr/qr-model.js';
import { SalesCustomer } from '../src/sales-models.js';
import { phoneHash } from '../src/qr/scan-service.js';

test('customer selects owned affected products; snapshots, server time, retries and privacy are preserved', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture(); let server;
  const recipients = config.backOfficeEmails; config.backOfficeEmails = [];
  try {
    await connectMySql(database.uri); await Ticket.init();
    const crm = await SalesCustomer.create({ name: 'Workshop', mobile: '9000000041', address: 'Workshop road Thane' });
    const [one, two, stranger, uninstalled] = await Machine.create([
      { machineCode: 'SERVICE001', status: 'registered', productType: 'Lift', model: 'L4', serialNumber: 'LIFT-100', salesCustomer: crm._id },
      { machineCode: 'SERVICE002', status: 'registered', productType: 'Balancer', model: 'B2', serialNumber: 'BAL-200', salesCustomer: crm._id },
      { machineCode: 'PRIVATE003', status: 'registered', productType: 'Private equipment', serialNumber: 'PRIVATE-300' },
      { machineCode: 'NOTREADY004', status: 'generated', productType: 'Not installed', salesCustomer: crm._id }
    ]);
    const [customer, second, other] = await Customer.create([
      { name: 'Workshop', mobile: '9000000041', machine: one._id, serialNumber: one.serialNumber },
      { name: 'Workshop', mobile: '9000000041', machine: two._id, serialNumber: two.serialNumber },
      { name: 'Other', mobile: '9000000042', machine: stranger._id, serialNumber: stranger.serialNumber }
    ]);
    const app = express(); app.use(express.json()); app.use(router); app.use(assignmentRouter); app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const token = (machine, owner) => jwt.sign({ role: 'machine-customer', identityVerified: 'otp', machine: machine.id, customerId: owner.id, phoneHash: phoneHash(owner.mobile) }, config.jwtSecret);
    const ownToken = token(one, customer);
    const call = async (actor, path, body, key) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: 'Bearer ' + actor } : {}), ...(key ? { 'Idempotency-Key': key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json() }; };
    assert.equal((await call(null, '/tickets/products')).status, 401);
    const choices = await call(ownToken, '/tickets/products'); assert.equal(choices.status, 200); assert.deepEqual(new Set(choices.data.items.map(p => p.serialNumber)), new Set(['LIFT-100', 'BAL-200'])); assert.equal(JSON.stringify(choices.data).includes('PRIVATE'), false); assert.equal(JSON.stringify(choices.data).includes('machineCode'), false);
    const body = { machineId: one.id, affectedMachineIds: [one.id, two.id], issueCategory: 'Noise', description: 'Both products make an unusual noise.', priority: 'High', createdAt: '2000-01-01', machineType: 'Forged product', affectedProducts: [{ productName: 'Forged' }] };
    for (const ids of [[], [one.id, one.id]]) assert.equal((await call(ownToken, '/tickets', { ...body, affectedMachineIds: ids })).status, 422);
    for (const ids of [[stranger.id], [uninstalled.id]]) assert.equal((await call(ownToken, '/tickets', { ...body, affectedMachineIds: ids })).status, 403);
    const created = await call(ownToken, '/tickets', body, 'service-products-retry'); assert.equal(created.status, 201, created.data.message);
    const saved = await Ticket.findOne({ ticketNumber: created.data.ticket.ticketNumber }); assert.equal(saved.affectedProducts.length, 2); assert.equal(saved.affectedProducts[0].productNumber, 'LIFT-100'); assert.equal(saved.affectedProducts[1].model, 'B2'); assert.equal(saved.machineType, 'Lift'); assert.ok(Math.abs(Date.now() - saved.createdAt.getTime()) < 15000);
    assert.equal((await call(ownToken, '/tickets', body, 'service-products-retry')).status, 200); assert.equal(await Ticket.countDocuments(), 1);
    await Machine.updateOne({ _id: two._id }, { model: 'Changed after ticket' }); assert.equal((await Ticket.findById(saved.id)).affectedProducts[1].model, 'B2');
    assert.equal((await call(token(two, second), '/tickets/mine')).data.items[0].affectedProducts.length, 2);
    assert.equal((await call(token(stranger, other), '/tickets/mine')).data.items.length, 0);
    assert.equal((await call(token(stranger, other), '/tickets', body)).status, 403);
    const qr = await QrCode.create({ code: 'QR-' + 'C'.repeat(24), batchId: 'ticket-test', status: 'assigned', customerType: 'crm', customerId: crm._id, customerKey: 'crm:' + crm.id });
    const qrToken = jwt.sign({ role: 'qr-customer', identityVerified: 'otp', code: qr.code, customerType: 'crm', customerId: crm.id, assignmentVersion: qr.version, phoneHash: phoneHash(crm.mobile) }, config.jwtSecret);
    assert.equal((await call(qrToken, '/tickets/products')).data.items.length, 2);
    const qrTicket = await call(qrToken, '/tickets', { ...body, machineId: two.id, affectedMachineIds: [two.id] }, 'qr-service'); assert.equal(qrTicket.status, 201, qrTicket.data.message);
    const qrSaved = await Ticket.findOne({ ticketNumber: qrTicket.data.ticket.ticketNumber }); assert.equal(String(qrSaved.salesCustomer), crm.id); assert.equal(qrSaved.customer, undefined);
    const admin = await User.create({ name: 'Admin', email: 'ticket-admin@test.invalid', passwordHash: 'test', role: 'admin' }); const adminToken = jwt.sign({ id: admin.id, role: 'admin' }, config.jwtSecret);
    const staffList = await call(adminToken, '/tickets'); assert.equal(staffList.status, 200); assert.equal(staffList.data.items.find(ticket => ticket._id === qrSaved.id).customer.name, crm.name);
    assert.equal((await call(adminToken, '/tickets/' + qrSaved.id)).data.ticket.customer.mobile, crm.mobile);
    assert.equal((await call(qrToken, '/tickets/mine')).data.items.length, 1);
    assert.equal((await call(qrToken, '/tickets', { ...body, machineId: stranger.id, affectedMachineIds: [stranger.id] })).status, 403);
    const engineer = await Engineer.create({ name: 'Assigned technician', mobile: '9000000061' });
    const otherEngineer = await Engineer.create({ name: 'Other technician', mobile: '9000000062' });
    const engineerToken = jwt.sign({ id: engineer.id, role: 'engineer' }, config.jwtSecret);
    const otherEngineerToken = jwt.sign({ id: otherEngineer.id, role: 'engineer' }, config.jwtSecret);
    const assign = () => fetch(`http://127.0.0.1:${server.address().port}/tickets/${qrSaved.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adminToken }, body: JSON.stringify({ assignedEngineer: engineer.id }) });
    assert.equal((await assign()).status, 200);
    assert.equal((await assign()).status, 200);
    const notifications = await call(engineerToken, '/engineer/notifications');
    assert.equal(notifications.data.unreadCount, 1);
    assert.equal(notifications.data.items[0].type, 'service');
    assert.equal(notifications.data.items[0].ticketNumber, qrSaved.ticketNumber);
    assert.equal(await EngineerNotification.countDocuments({ engineer: engineer._id }), 1, 'saving unchanged assignment must not duplicate notifications');
    assert.equal((await call(otherEngineerToken, '/engineer/notifications')).data.items.length, 0);
    assert.equal((await call(engineerToken, '/engineer/tickets')).data.items[0].ticketNumber, qrSaved.ticketNumber);
    assert.equal((await call(otherEngineerToken, '/engineer/tickets')).data.items.length, 0);
    const companyToken = jwt.sign({ role: 'company-customer', identityVerified: 'otp', phoneHash: phoneHash(crm.mobile) }, config.jwtSecret);
    const companyHistory = await call(companyToken, '/tickets/mine');
    assert.equal(companyHistory.status, 200);
    const tracked = companyHistory.data.items.find(ticket => ticket.ticketNumber === qrSaved.ticketNumber);
    assert.equal(tracked.status, 'Assigned');
    assert.equal(tracked.assignedEngineer.name, engineer.name);
    assert.equal(tracked.assignedEngineer.mobile, undefined, 'customer tracking exposes only the engineer display name');
    const statusResponse = await fetch(`http://127.0.0.1:${server.address().port}/engineer/tickets/${qrSaved.id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + engineerToken }, body: JSON.stringify({ status: 'In Progress' }) });
    assert.equal(statusResponse.status, 200);
    assert.equal((await call(companyToken, '/tickets/mine')).data.items.find(ticket => ticket.ticketNumber === qrSaved.ticketNumber).status, 'In Progress');
    assert.equal((await call(token(stranger, other), '/tickets/mine')).data.items.length, 0);
    await QrCode.updateOne({ _id: qr._id }, { $inc: { version: 1 } }); assert.equal((await call(qrToken, '/tickets/products')).status, 403);
  } finally { config.backOfficeEmails = recipients; if (server) await new Promise(resolve => server.close(resolve)); await disconnectMySql(); await database.stop(); }
});
