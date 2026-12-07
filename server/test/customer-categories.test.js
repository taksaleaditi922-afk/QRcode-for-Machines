import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import fieldRouter from '../src/field-routes.js';
import { CustomerCategory } from '../src/customer-categories.js';
import { User, Engineer, Machine, Customer } from '../src/models.js';
import { SalesCustomer } from '../src/sales-models.js';
import { config } from '../src/config.js';
test('admin category hierarchy is shared and validated per CRM or registered customer', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture(); let server;
  try {
    await connectMySql(database.uri); await CustomerCategory.init();
    const admin = await User.create({ name: 'Category Admin', email: 'category@test.invalid', role: 'admin', passwordHash: 'unused' });
    const sales = await User.create({ name: 'Sales', email: 'cat-sales@test.invalid', role: 'sales', passwordHash: 'unused' });
    const engineerDoc = await Engineer.create({ name: 'Engineer', mobile: '9000000098' }); const engineer = { id: engineerDoc.id, role: 'engineer' };
    const app = express(); app.use(express.json()); app.use(fieldRouter); app.use((e, req, res, next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const headers = user => user ? { Authorization: 'Bearer ' + jwt.sign({ id: user.id, role: user.role }, config.jwtSecret) } : {};
    const call = async (user, path, method = 'GET', body) => { const r = await fetch(base + path, { method, headers: { ...headers(user), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json() }; };
    assert.equal((await call(null, '/field/categories')).status, 401);
    const category = await call(admin, '/field/categories', 'POST', { name: 'Workshops' }); assert.equal(category.status, 201);
    const sub = await call(admin, '/field/categories', 'POST', { name: 'Car workshop', parent: category.data._id }); assert.equal(sub.status, 201);
    const second = await call(admin, '/field/categories', 'POST', { name: 'Dealers' });
    assert.equal((await call(admin, '/field/categories', 'POST', { name: ' workshops ' })).status, 409);
    assert.equal((await call(admin, '/field/categories', 'POST', { name: 'Too deep', parent: sub.data._id })).status, 422);
    for (const staff of [sales, engineer]) {
      assert.equal((await call(staff, '/field/categories')).data.items.length, 3);
      assert.equal((await call(staff, '/field/categories', 'POST', { name: 'Blocked' })).status, 403);
      assert.equal((await call(staff, '/field/categories/' + category.data._id, 'PATCH', { name: 'Blocked rename' })).status, 403);
    }
    // These classification fixtures intentionally share contact details; their duplicates have been reviewed.
    const payload = { duplicateReviewed: true, name: 'Customer workshop', mobile: '9000000051', address: 'Workshop road Pune', location: { latitude: 18.52, longitude: 73.85 }, category: category.data._id, subCategory: sub.data._id, gstin: '27ABCDE1234F1Z5', email: 'owner@test.invalid', shippingAddress: 'Shipping workshop Pune' };
    Object.assign(payload, { contactPerson: 'Primary contact', userName: 'Machine operator', userMobile: '+91 9000000061' });
    const customer = await call(sales, '/field/customers', 'POST', { ...payload, openingBalance: 2500, openingBalanceDate: '2026-11-14' }); assert.equal(customer.status, 201, customer.data.message); assert.equal(customer.data.category, category.data._id); assert.equal(customer.data.gstin, payload.gstin); assert.equal(customer.data.contactPerson, 'Primary contact'); assert.equal(customer.data.userMobile, '+919000000061'); assert.equal(customer.data.openingBalance, 0);
    const balancePath = '/field/customers/crm/' + customer.data._id;
    assert.equal((await call(admin, balancePath, 'PATCH', { ...payload, version: customer.data.version, openingBalance: 2500 })).status, 422);
    assert.equal((await call(admin, balancePath, 'PATCH', { ...payload, version: customer.data.version, openingBalance: 2500, openingBalanceDate: '2026-02-30' })).status, 422);
    const other = await call(engineer, '/field/customers', 'POST', { ...payload, mobile: '9000000052', category: second.data._id, subCategory: '' }); assert.equal(other.status, 201, other.data.message);
    assert.equal((await call(admin, '/field/customers', 'POST', { ...payload, category: second.data._id })).status, 422);
    const path = '/field/customers/crm/' + customer.data._id;
    assert.equal((await call(engineer, path, 'PATCH', { ...payload, version: customer.data.version })).status, 403);
    const update = await call(sales, path, 'PATCH', { ...payload, version: customer.data.version, category: second.data._id, subCategory: '' }); assert.equal(update.status, 200); assert.equal(update.data.subCategory, null);
    assert.equal((await call(admin, path + '/history')).data.items[0].actorName, sales.name);
    const balance = await call(admin, path, 'PATCH', { ...payload, category: second.data._id, subCategory: '', version: update.data.version, openingBalance: -1500.50, openingBalanceDate: '2026-11-14' }); assert.equal(balance.status, 200, balance.data.message); assert.equal(balance.data.openingBalance, -1500.50); assert.equal(balance.data.openingBalanceDate, '2026-11-14');
    const renamed = await call(admin, '/field/categories/' + second.data._id, 'PATCH', { name: 'Product dealers' }); assert.equal(renamed.status, 200); assert.equal((await SalesCustomer.findById(customer.data._id)).category.toString(), second.data._id);
    const machine = await Machine.create({ machineCode: 'CATEGORYTEST001' });
    const registered = await Customer.create({ name: 'Registered', mobile: '9000000053', address: 'Registered road Pune', machine: machine._id, serialNumber: 'CAT-S1' });
    const registeredUpdate = await call(admin, '/field/customers/registered/' + registered.id, 'PATCH', { ...payload, mobile: registered.mobile, version: 0 }); assert.equal(registeredUpdate.status, 200); assert.equal(registeredUpdate.data.subCategory, sub.data._id);
    const body = new FormData(); body.append('file', new Blob(['name,mobile,address,category,subCategory\nImported workshop,9000000054,Imported road Pune,Workshops,Car workshop\nBad mapping,9000000055,Invalid mapping road,Workshops,Wrong\n']), 'customers.csv');
    const imported = await fetch(base + '/field/customers/import?preview=false', { method: 'POST', headers: headers(admin), body }); const result = await imported.json(); assert.equal(imported.status, 200); assert.equal(result.importedCount, 1); assert.equal(result.skippedCount, 1);
    assert.equal((await SalesCustomer.find()).find(c => c.name === 'Imported workshop').subCategory.toString(), sub.data._id);
    const linked = await call(sales, '/field/customers', 'POST', { ...payload, mobile: '9000000081', ownerName: 'Workshop owner', ownerMobile: '+91 90000 00082', managerSameAsOwner: true, managerName: 'Ignored manager', managerMobile: '123' });
    assert.equal(linked.status, 201, linked.data.message); assert.equal(linked.data.ownerMobile, '+919000000082'); assert.equal(linked.data.managerName, 'Workshop owner'); assert.equal(linked.data.managerMobile, '+919000000082'); assert.equal(linked.data.managerSameAsOwner, true);
    const storedOwner = await SalesCustomer.collection.findOne({ _id: new mongoose.Types.ObjectId(linked.data._id) }); assert.notEqual(storedOwner.ownerMobile, '+919000000082');
    const ownerHistory = await call(admin, '/field/customers/crm/' + linked.data._id + '/history'); assert.equal(ownerHistory.data.items[0].changes.ownerMobile.after, '+919000000082');
    const ownerBody = { ...payload, mobile: registered.mobile, version: registeredUpdate.data.version, ownerName: 'Registered owner', ownerMobile: '9000000083', managerSameAsOwner: true };
    const ownerUpdate = await call(admin, '/field/customers/registered/' + registered.id, 'PATCH', ownerBody); assert.equal(ownerUpdate.status, 200, ownerUpdate.data.message); assert.equal(ownerUpdate.data.managerName, 'Registered owner'); assert.equal(ownerUpdate.data.managerMobile, '9000000083');
    const directory = await call(sales, '/field/customers'); assert.equal(directory.data.items.find(c => c._id === registered.id).ownerMobile, '9000000083');
    assert.equal((await call(admin, '/field/customers', 'POST', { ...payload, ownerMobile: '123' })).status, 422);
    assert.equal((await call(admin, '/field/customers', 'POST', { ...payload, managerSameAsOwner: true })).status, 422);
  } finally { if (server) await new Promise(resolve => server.close(resolve)); await disconnectMySql(); await database.stop(); }
});
