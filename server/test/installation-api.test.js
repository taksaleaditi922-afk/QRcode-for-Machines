import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import router from '../src/routes.js';
import { config } from '../src/config.js';
import { Engineer, Machine, Installation, EngineerAttendanceRecord } from '../src/models.js';
import { SalesCustomer } from '../src/sales-models.js';

test('installation persists selfie, GPS and owner-linked manager without creating daily attendance', { timeout: 120000 }, async () => {
  const mongo = await MongoMemoryServer.create(); let server;
  const notificationRecipients = config.backOfficeEmails; config.backOfficeEmails = [];
  try {
    await mongoose.connect(mongo.getUri());
    const engineer = await Engineer.create({ name: 'Installer', mobile: '9000000071', pendingInstallation: 'INSTALLSELFIE001' });
    const customer = await SalesCustomer.create({ name: 'Workshop', mobile: '9000000072', address: 'Workshop road Thane', ownerName: 'Owner', ownerMobile: '9000000073', managerSameAsOwner: true });
    const machine = await Machine.create({ machineCode: 'INSTALLSELFIE001', assignedEngineer: engineer._id, salesCustomer: customer._id });
    const app = express(); app.use(express.json()); app.use(router); app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const authorization = 'Bearer ' + jwt.sign({ id: engineer.id, role: 'engineer' }, config.jwtSecret);
    const call = async (path, body) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: authorization }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json() }; };
    const lookup = await call('/machines/lookup/' + machine.machineCode); assert.equal(lookup.status, 200); assert.equal(lookup.data.linkedCustomer.ownerMobile, '9000000073'); assert.equal(lookup.data.linkedCustomer.managerSameAsOwner, true);
    const photo = { filename: 'a'.repeat(32) + '.jpg', url: '/uploads/' + 'a'.repeat(32) + '.jpg' };
    const body = { machineCode: machine.machineCode, serialNumber: 'SERIAL-1', customerName: 'Workshop', customerMobile: '9000000072', siteAddress: 'Workshop road Thane', productType: 'Lift', photos: [photo], installationPhoto: photo, attendancePhoto: photo, reportType: 'Installation', trainingRecipientName: 'Trainee', trainingRecipientMobile: '9000000074', ownerName: 'Owner Updated', ownerMobile: '9000000075', managerSameAsOwner: true, managerName: 'Ignore this', managerMobile: 'invalid', mechanicName: 'Mechanic', mechanicMobile: '9000000076', state: 'Maharashtra', district: 'Thane', city: 'Thane', pinCode: '400615', location: { latitude: 19.27, longitude: 72.96 }, reportText: 'Machine installed and training completed.' };
    assert.equal((await call('/installations', { ...body, location: undefined })).status, 422);
    assert.equal((await call('/installations', { ...body, attendancePhoto: undefined })).status, 422);
    const result = await call('/installations', body); assert.equal(result.status, 201, result.data.message);
    const installation = await Installation.findOne({ machine: machine._id });
    assert.equal(installation.serviceReport.managerName, body.ownerName); assert.equal(installation.serviceReport.managerMobile, body.ownerMobile); assert.equal(installation.serviceReport.managerSameAsOwner, true);
    assert.equal(installation.serviceReport.attendancePhoto.url, photo.url); assert.equal(installation.location.latitude, 19.27);
    assert.equal(await EngineerAttendanceRecord.countDocuments(), 0);
  } finally { config.backOfficeEmails = notificationRecipients; if (server) await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await mongo.stop(); }
});
