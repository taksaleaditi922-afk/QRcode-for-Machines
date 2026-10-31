import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import router, { nearbyQuery } from '../src/nearby-routes.js';
import { point, geocode } from '../src/customer-location.js';
import { Customer, User, Engineer } from '../src/models.js';
import { SalesCustomer } from '../src/sales-models.js';
import { config } from '../src/config.js';
import { backfillCustomerGPS } from '../src/customer-location-backfill.js';

test('coordinates, query bounds and geocoder failures', async () => {
  assert.deepEqual(point({ latitude: 0, longitude: 0 }), { type: 'Point', coordinates: [0, 0] });
  assert.equal(point({ latitude: '', longitude: 20 }), undefined);
  assert.equal(point({ latitude: 91, longitude: 20 }), undefined);
  for (const q of [{}, { lat: '', lng: '0' }, { lat: '91', lng: '0' }, { lat: '0', lng: '0', radius: '-1' }, { lat: '0', lng: '0', radius: '100001' }, { lat: ['1'], lng: '0' }]) assert.throws(() => nearbyQuery(q));
  assert.equal(nearbyQuery({ lat: '0', lng: '0' }).radius, 10000);
  const fetcher = async () => ({ ok: true, json: async () => ({ status: 'OK', results: [{ geometry: { location: { lat: 19, lng: 73 } } }] }) });
  assert.deepEqual((await geocode('Test address', { key: 'fixture', fetcher })).geo.coordinates, [73, 19]);
  assert.equal((await geocode('Test', { key: 'fixture', fetcher: async () => { throw Error('network'); } })).status, 'unavailable');
  assert.equal((await geocode('Test', { key: 'fixture', fetcher: async () => ({ ok: true, json: async () => ({ status: 'ZERO_RESULTS' }) }) })).status, 'not_found');
});

test('nearby uses both geo indexes, decrypts CRM, orders by distance, excludes deleted and enforces RBAC', { timeout: 120000 }, async () => {
  const mongo = await MongoMemoryServer.create(); let server;
  try {
    await mongoose.connect(mongo.getUri()); await Promise.all([Customer.init(), SalesCustomer.init()]);
    const sales = await User.create({ name: 'Sales', email: 'nearby@test.invalid', passwordHash: 'fixture', role: 'sales' });
    const service = await User.create({ name: 'Service', email: 'nearby-service@test.invalid', passwordHash: 'fixture', role: 'service' });
    const engineer = await Engineer.create({ name: 'Engineer', mobile: '9000000011' });
    const crm = await SalesCustomer.create({ name: 'Near CRM', mobile: '9000000001', address: 'Mumbai workshop', location: { latitude: 19.001, longitude: 73 } });
    await Customer.create({ name: 'Registered', mobile: '9000000002', address: 'Mumbai', machine: new mongoose.Types.ObjectId(), serialNumber: 'S1', location: { latitude: 19.002, longitude: 73 } });
    await SalesCustomer.create({ name: 'Far away', mobile: '9000000003', address: 'Pune workshop', location: { latitude: 18.52, longitude: 73.85 } });
    await SalesCustomer.create({ name: 'Deleted', mobile: '9000000004', address: 'Deleted workshop', deletedAt: new Date(), location: { latitude: 19, longitude: 73 } });
    await SalesCustomer.create({ name: 'No GPS', mobile: '9000000005', address: 'Unknown workshop' });
    const app = express(); app.use(router); app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const call = async (actor, query = '?lat=19&lng=73&radius=1000') => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/customers/nearby${query}`, { headers: actor ? { Authorization: `Bearer ${jwt.sign(actor, config.jwtSecret)}` } : {} });
      return { status: response.status, data: await response.json() };
    };
    assert.equal((await call()).status, 401);
    assert.equal((await call({ id: service.id, role: 'service' })).status, 403);
    const actor = { id: sales.id, role: 'sales' };
    assert.equal((await call(actor, '?lat=NaN&lng=73')).status, 422);
    const response = await call(actor); assert.equal(response.status, 200);
    assert.deepEqual(response.data.items.map(c => c.name), ['Near CRM', 'Registered']);
    assert.equal(response.data.items[0].mobile, '9000000001'); assert.equal(response.data.missingLocation, 1);
    assert.ok(response.data.items[0].distanceMeters < response.data.items[1].distanceMeters);
    assert.equal((await call({ id: engineer.id, role: 'engineer' })).status, 200);
    await SalesCustomer.findOneAndUpdate({ _id: crm.id }, { $set: { location: { latitude: 18, longitude: 72 } } }, { runValidators: true });
    assert.equal((await call(actor)).data.items.length, 1);
    await SalesCustomer.collection.updateOne({ _id: crm._id }, { $unset: { geoLocation: '', locationSource: '', geocodingStatus: '' } });
    assert.equal(await backfillCustomerGPS(), 1);
    assert.equal(await backfillCustomerGPS(), 0);
    assert.deepEqual((await SalesCustomer.findById(crm.id)).geoLocation.coordinates, [72, 18]);
    engineer.active = false; await engineer.save(); assert.equal((await call({ id: engineer.id, role: 'engineer' })).status, 403);
  } finally { if (server) await new Promise(r => server.close(r)); await mongoose.disconnect(); await mongo.stop(); }
});
