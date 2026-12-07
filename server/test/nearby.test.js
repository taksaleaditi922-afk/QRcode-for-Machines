import salesRouter from '../src/sales-routes.js';
import fieldRouter from '../src/field-routes.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import router, { nearbyQuery } from '../src/nearby-routes.js';
import { point, geocode, reverseGeocode } from '../src/customer-location.js';
import { Customer, User, Engineer, Machine } from '../src/models.js';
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
  let reverseUrl; let reverseHeaders;
  const place = await reverseGeocode(19.12345, 73.12345, {
    minIntervalMs: 0,
    fetcher: async (url, options) => {
      reverseUrl = new URL(url); reverseHeaders = options.headers;
      return { ok: true, json: async () => ({ display_name: 'Road, Mumbai, Maharashtra, India', address: { city: 'Mumbai', state: 'Maharashtra', state_district: 'Mumbai Suburban', postcode: '400001' } }) };
    }
  });
  assert.deepEqual(place, { address: 'Road, Mumbai, Maharashtra, India', city: 'Mumbai', state: 'Maharashtra', district: 'Mumbai Suburban', pinCode: '400001' });
  assert.equal(reverseUrl.hostname, 'nominatim.openstreetmap.org');
  assert.equal(reverseHeaders['User-Agent'], 'QR-Machine-Care/1.0');
  assert.equal(reverseUrl.searchParams.get('lat'), '19.12345');
  assert.throws(() => reverseGeocode(91, 73, { minIntervalMs: 0 }), /valid latitude and longitude/);
});

test('nearby uses both geo indexes, decrypts CRM, orders by distance, excludes deleted and enforces RBAC', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture(); let server;
  try {
    await connectMySql(database.uri); await Promise.all([Customer.init(), SalesCustomer.init()]);
    const sales = await User.create({ name: 'Sales', email: 'nearby@test.invalid', passwordHash: 'fixture', role: 'sales' });
    const service = await User.create({ name: 'Service', email: 'nearby-service@test.invalid', passwordHash: 'fixture', role: 'service' });
    const engineer = await Engineer.create({ name: 'Engineer', mobile: '9000000011' });
    const crm = await SalesCustomer.create({ name: 'Near CRM', mobile: '9000000001', address: 'Mumbai workshop', location: { latitude: 19.001, longitude: 73 } });
    await Customer.create({ name: 'Registered', mobile: '9000000002', address: 'Mumbai', machine: new mongoose.Types.ObjectId(), serialNumber: 'S1', location: { latitude: 19.002, longitude: 73 } });
    await SalesCustomer.create({ name: 'Far away', mobile: '9000000003', address: 'Pune workshop', location: { latitude: 18.52, longitude: 73.85 } });
    await SalesCustomer.create({ name: 'Deleted', mobile: '9000000004', address: 'Deleted workshop', deletedAt: new Date(), location: { latitude: 19, longitude: 73 } });
    await SalesCustomer.create({ name: 'No GPS', mobile: '9000000005', address: 'Unknown workshop' });
    const app = express(); app.use(express.json()); app.use(router); app.use(fieldRouter); app.use('/sales', salesRouter); app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }));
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
    const admin = await User.create({ name: 'Admin', email: 'new-customer-admin@test.invalid', passwordHash: 'fixture', role: 'admin' });
    const otherSales = await User.create({ name: 'Other salesperson', email: 'new-customer-other@test.invalid', passwordHash: 'fixture', role: 'sales' });
    const api = async (person, path, method = 'GET', body) => { const r = await fetch('http://127.0.0.1:' + server.address().port + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: person.id, role: person.role || 'engineer' }, config.jwtSecret) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json() }; };
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (url, options) => String(url).startsWith('https://nominatim.openstreetmap.org/') ? Promise.resolve(new Response(JSON.stringify({ display_name: 'Workshop road, Thane, Maharashtra', address: { state: 'Maharashtra', county: 'Thane', city: 'Thane', postcode: '400615' } }), { headers: { 'Content-Type': 'application/json' } })) : originalFetch(url, options);
    try {
      for (const actor of [admin, sales, engineer]) {
        const located = await api(actor, '/field/location/reverse?latitude=19&longitude=73'); assert.equal(located.status, 200); assert.equal(located.data.state, 'Maharashtra'); assert.equal(located.data.district, 'Thane'); assert.equal(located.data.pinCode, '400615');
      }
      await Machine.create({ machineCode: 'GPSPENDING001' }); engineer.pendingInstallation = 'GPSPENDING001'; await engineer.save();
      assert.equal((await api(engineer, '/field/location/reverse?latitude=19&longitude=73')).status, 200);
      assert.equal((await api(engineer, '/field/session')).status, 423);
      engineer.pendingInstallation = undefined; await engineer.save();
    } finally { globalThis.fetch = originalFetch; }
    assert.equal((await api(sales, '/field/location/reverse?latitude=91&longitude=73')).status, 422);
    assert.equal((await api({ id: sales.id, role: 'sales' }, '/field/location/reverse')).status, 422);
    const newCustomer = { name: 'Salesperson added workshop', mobile: '9000000030', address: 'Customer site Mumbai', city: 'Mumbai', state: 'Maharashtra', district: 'Mumbai Suburban', pinCode: '400001', location: { latitude: 19.0002, longitude: 73 }, grade: 'C', creditDays: 300, creditLimit: 999999 };
    assert.equal((await api(sales, '/sales/customers', 'POST', { ...newCustomer, location: undefined })).status, 422);
    assert.equal((await api(engineer, '/sales/customers', 'POST', newCustomer)).status, 403);
    for (const [change, field] of [[{ name: 'A' }, 'name'], [{ address: 'Pune' }, 'address'], [{ mobile: '123' }, 'mobile'], [{ location: { latitude: 91, longitude: 73 } }, 'location.latitude']]) {
      const invalid = await api(sales, '/sales/customers', 'POST', { ...newCustomer, ...change }); assert.equal(invalid.status, 422); assert.notEqual(invalid.data.message, 'Invalid value'); assert.equal(invalid.data.errors[0].path, field);
    }
    const added = await api(sales, '/sales/customers', 'POST', { ...newCustomer, mobile: '(+91) 90000-00030', managerMobile: '+91 90000 00031' }); assert.equal(added.status, 201, JSON.stringify(added.data)); assert.equal(added.data.mobile, '+919000000030'); assert.equal(added.data.managerMobile, '+919000000031');
    assert.deepEqual(added.data.geoLocation.coordinates, [73, 19.0002]); assert.equal(added.data.city, 'Mumbai'); assert.equal(added.data.state, 'Maharashtra'); assert.equal(added.data.pinCode, '400001'); assert.equal(added.data.grade, 'B'); assert.equal(added.data.creditLimit, 0); assert.equal(added.data.creditDays, 0);
    assert.equal(added.data.createdBy, sales.id); assert.equal(added.data.createdByName, sales.name);
    assert.equal(added.data.district, 'Mumbai Suburban');
    for (const person of [admin, otherSales, engineer]) {
      const directory = await api(person, '/field/customers'); assert.equal(directory.status, 200); assert.ok(directory.data.items.some(c => c._id === added.data._id));
      const near = await api(person, '/customers/nearby?lat=19&lng=73&radius=1000'); assert.equal(near.status, 200); assert.ok(near.data.items.some(c => c._id === added.data._id && c.distanceMeters < 100));
    }
    const creationHistory = await api(admin, '/field/customers/crm/' + added.data._id + '/history'); assert.equal(creationHistory.data.items[0].actorName, sales.name); assert.equal(creationHistory.data.items[0].changes.name.after, newCustomer.name);
    engineer.active = false; await engineer.save(); assert.equal((await call({ id: engineer.id, role: 'engineer' })).status, 403);
  } finally { if (server) await new Promise(r => server.close(r)); await disconnectMySql(); await database.stop(); }
});
