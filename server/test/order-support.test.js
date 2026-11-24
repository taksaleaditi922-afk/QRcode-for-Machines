import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import router from '../src/sales-routes.js';
import { User, Machine } from '../src/models.js';
import { SalesCustomer, Product, Quotation, SalesOrder } from '../src/sales-models.js';
import { config } from '../src/config.js';
test('standalone database safely blocks combined approval and order conversion', { timeout: 120000 }, async () => {
  const mongo = await MongoMemoryServer.create(); let server;
  try {
    await mongoose.connect(mongo.getUri());
    const admin = await User.create({ name: 'Admin', email: 'approval@test.invalid', passwordHash: 'fixture', role: 'admin' });
    const customer = await SalesCustomer.create({ name: 'Workshop', address: 'Workshop address', mobile: '9000000055' });
    const product = await Product.create({ name: 'Lift', make: 'VR1', model: 'L1', stock: 3, price: 100 });
    const quote = await Quotation.create({ clientId: 'standalone-test', number: 'TEST-APPROVAL', approvalRequired: true, createdByRole: 'sales', salesperson: admin._id, customer: customer._id, customerSnapshot: customer.toObject(), validUntil: new Date(Date.now() + 86400000), status: 'Accepted', items: [{ product: product.id, quantity: 1 }], totals: { total: 10000 } });
    const app = express(); app.use(express.json()); app.use(router); app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const call = async (path, method = 'GET') => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { Authorization: 'Bearer ' + jwt.sign({ id: admin.id, role: 'admin' }, config.jwtSecret) } }); return { status: r.status, data: await r.json() }; };
    assert.equal((await call('/access')).data.orderConversionAvailable, false);
    assert.equal((await call('/quotations')).data.items[0].approvalStatus, 'pending');
    const approved = await call(`/quotations/${quote.id}/approve`, 'POST'); assert.equal(approved.status, 503); assert.equal((await Quotation.findById(quote.id)).approvedBy, undefined);
    const blocked = await call(`/quotations/${quote.id}/order`, 'POST'); assert.equal(blocked.status, 503); assert.match(blocked.data.message, /replica set/);
    assert.equal((await Product.findById(product.id)).stock, 3); assert.equal(await Machine.countDocuments(), 0); assert.equal(await SalesOrder.countDocuments(), 0); assert.equal((await Quotation.findById(quote.id)).status, 'Accepted');
  } finally { if (server) await new Promise(r => server.close(r)); await mongoose.disconnect(); await mongo.stop(); }
});
