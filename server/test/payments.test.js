import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import router, { paymentWebhook, revenue } from '../src/payment-routes.js';
import { Payment, PaymentSale } from '../src/payment-models.js';
import { User, Engineer, Customer } from '../src/models.js';
import { SalesCustomer } from '../src/sales-models.js';
import { config } from '../src/config.js';
import { parse, paymentInput, dateFilter, signatureValid } from '../src/payment-domain.js';
import ExcelJS from 'exceljs';

test('payment validation rejects fractional paise, invalid dates and forged signatures', () => {
  for (const amount of [0, -1, 1.001, Infinity, '100']) assert.throws(() => parse(paymentInput, { requestId: randomUUID(), amount, method: 'cash' }));
  assert.throws(() => parse(paymentInput, { requestId: randomUUID(), amount: 100, method: 'UPI' }));
  assert.throws(() => parse(paymentInput, { requestId: randomUUID(), amount: 100, method: 'UPI', reference: 'UTR-1' }));
  assert.equal(parse(paymentInput, { requestId: randomUUID(), amount: 100, method: 'other' }).reference, '');
  assert.equal(parse(paymentInput, { requestId: randomUUID(), amount: 100, method: 'UPI', reference: 'UTR-1', proofUrl: '/uploads/0123456789abcdef0123456789abcdef.png' }).method, 'UPI');
  for (const from of ['2026-02-30', '2026-99-99', '', ['2026-01-01']]) assert.throws(() => dateFilter({ from }));
  assert.throws(() => dateFilter({ from: '2026-02-01', to: '2026-01-01' }));
  assert.equal(signatureValid(Buffer.from('{}'), 'x', 'secret'), false);
  assert.equal(signatureValid({}, 'a'.repeat(64), 'secret'), false);
});

test('sales, instalments, approvals, own-only access, refunds and signed webhooks', { timeout: 120000 }, async () => {
  const mongo = await MongoMemoryServer.create(); let server; const oldSecret = config.razorpayWebhookSecret; const oldKey = config.razorpayKeyId; const oldKeySecret = config.razorpayKeySecret; const originalFetch = globalThis.fetch;
  try {
    config.razorpayWebhookSecret = 'test-webhook-secret'; config.razorpayKeyId = '';
    await mongoose.connect(mongo.getUri()); await Promise.all([Payment.init(), PaymentSale.init()]);
    const admin = await User.create({ name: 'Admin', email: 'payment-admin@test.invalid', passwordHash: 'fixture', role: 'admin' });
    const salesperson = await User.create({ name: 'Sales', email: 'payment-sales@test.invalid', passwordHash: 'fixture', role: 'sales' });
    const other = await User.create({ name: 'Other sales', email: 'payment-other@test.invalid', passwordHash: 'fixture', role: 'sales' });
    const engineer = await Engineer.create({ name: 'Engineer', mobile: '9000000020' });
    const customer = await SalesCustomer.create({ name: 'Payment workshop', mobile: '9000000021', address: 'Pune workshop road' });
    const app = express(); app.post('/webhooks/payment', express.raw({ type: 'application/json' }), paymentWebhook); app.use(express.json()); app.use(router); app.get('/health', (_req, res) => res.json({ ok: true })); app.use((e, _req, res, _next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    async function call(user, path, method = 'GET', body) {
      const role = user?.role || (user?.mobile ? 'engineer' : undefined);
      const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user.id, role }, config.jwtSecret)}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json() };
    }
    assert.equal((await call(null, '/health')).status, 200);
    assert.equal((await call(null, '/sales')).status, 401);
    assert.equal((await call(engineer, '/sales')).status, 403);
    assert.equal((await call(salesperson, '/admin/revenue')).status, 403);
    const saleBody = { requestId: randomUUID(), customerId: customer.id, product: 'Workshop lift', totalAmount: 1000 };
    assert.equal((await call(salesperson, '/sales', 'POST', { ...saleBody, salespersonId: other.id })).status, 403);
    const sale = await call(salesperson, '/sales', 'POST', saleBody); assert.equal(sale.status, 201); assert.equal(sale.data.paymentStatus, 'pending');
    assert.equal((await call(salesperson, '/sales', 'POST', saleBody)).data._id, sale.data._id);
    assert.equal((await call(salesperson, '/sales', 'POST', { ...saleBody, totalAmount: 2 })).status, 409);
    assert.equal((await call(admin, '/admin/revenue')).data.totals.netRevenue, 0);
    assert.equal((await call(other, `/sales/${sale.data._id}/payments`)).status, 404);
    const paymentBody = { requestId: randomUUID(), amount: 400, method: 'cash' };
    const payment = await call(salesperson, `/sales/${sale.data._id}/payments`, 'POST', paymentBody); assert.equal(payment.status, 201);
    assert.equal((await call(salesperson, `/sales/${sale.data._id}/payments`, 'POST', paymentBody)).data.payment._id, payment.data.payment._id);
    assert.equal((await call(salesperson, `/sales/${sale.data._id}/payments`, 'POST', { ...paymentBody, amount: 401 })).status, 409);
    assert.equal((await call(salesperson, '/me/revenue')).data.totals.pending, 40000); assert.equal((await call(admin, '/sales')).data.items[0].approvalPending, 40000);
    assert.equal((await call(salesperson, '/me/revenue')).data.totals.netRevenue, 0);
    const paymentId = payment.data.payment._id;
    assert.equal((await call(salesperson, `/payments/${paymentId}/confirm`, 'PATCH')).status, 403);
    await Promise.all([call(admin, `/payments/${paymentId}/confirm`, 'PATCH'), call(admin, `/payments/${paymentId}/confirm`, 'PATCH')]);
    assert.equal((await Payment.findById(paymentId)).audit.filter(a => a.action === 'confirmed').length, 1);
    assert.equal((await call(salesperson, '/sales')).data.items[0].paymentStatus, 'partial'); assert.equal((await call(admin, '/sales')).data.items[0].approvalPending, 0);
    assert.equal((await call(other, '/me/revenue')).data.totals.netRevenue, 0);
    const p2 = await call(salesperson, `/sales/${sale.data._id}/payments`, 'POST', { requestId: randomUUID(), amount: 600, method: 'UPI', reference: 'UPI-TEST-1', proofUrl: '/uploads/0123456789abcdef0123456789abcdef.png' });
    await call(admin, `/payments/${p2.data.payment._id}/confirm`, 'PATCH');
    assert.equal((await call(salesperson, '/sales')).data.items[0].paymentStatus, 'paid');
    const refund = { requestId: randomUUID(), amount: 100, reason: '$literal reason preserved' };
    assert.equal((await call(salesperson, `/payments/${paymentId}/refunds`, 'POST', refund)).status, 403);
    assert.equal((await call(admin, `/payments/${paymentId}/refunds`, 'POST', refund)).status, 200);
    assert.equal((await call(admin, `/payments/${paymentId}/refunds`, 'POST', refund)).status, 200);
    assert.equal((await Payment.findById(paymentId)).refunds[0].reason, refund.reason);
    assert.equal((await call(admin, '/admin/revenue')).data.totals.netRevenue, 90000);
    const concurrent = await Promise.all([1, 2].map(() => call(admin, `/payments/${paymentId}/refunds`, 'POST', { requestId: randomUUID(), amount: 300, reason: 'Remaining refund' })));
    assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 409]);
    assert.equal((await Payment.findById(paymentId)).status, 'refunded');
    const rejected = await call(salesperson, `/sales/${sale.data._id}/payments`, 'POST', { requestId: randomUUID(), amount: 50, method: 'cheque', reference: 'CHQ1' });
    assert.equal((await call(admin, `/payments/${rejected.data.payment._id}/reject`, 'PATCH', { reason: 'Cheque not cleared' })).status, 200);
    assert.equal((await call(admin, `/payments/${rejected.data.payment._id}/confirm`, 'PATCH')).status, 409);
    const online = await Payment.create({ saleId: sale.data._id, salespersonId: salesperson._id, amount: 10000, method: 'online', recordedBy: salesperson._id, requestId: randomUUID(), providerOrderId: 'order_test', audit: [] });
    assert.equal((await call(admin, `/payments/${online.id}/confirm`, 'PATCH')).status, 403);
    const payload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_test', order_id: 'order_test', status: 'captured', currency: 'INR', amount: 10000 } } } };
    async function hook(data, forged = false) { const raw = JSON.stringify(data); const signature = createHmac('sha256', config.razorpayWebhookSecret).update(raw).digest('hex'); const r = await fetch(base + '/webhooks/payment', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': forged ? '0'.repeat(64) : signature }, body: raw }); return r.status; }
    assert.equal(await hook(payload, true), 401);
    const wrong = structuredClone(payload); wrong.payload.payment.entity.amount = 999; assert.equal(await hook(wrong), 409);
    assert.equal(await hook(payload), 200); assert.equal(await hook(payload), 200);
    assert.equal((await Payment.findById(online.id)).audit.length, 1);
    const refundHook = { event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_test', payment_id: 'pay_test', amount: 2500, status: 'processed' } } } };
    assert.equal(await hook(refundHook), 200); assert.equal(await hook(refundHook), 200);
    assert.equal((await Payment.findById(online.id)).refunds.length, 1);
    assert.equal((await call(other, `/payments/${online.id}/checkout`)).status, 404);
    assert.equal((await call(salesperson, `/sales/${sale.data._id}/payments`, 'POST', { requestId: randomUUID(), amount: 10, method: 'online' })).status, 503);
    config.razorpayKeyId = 'rzp_test_fixture'; config.razorpayKeySecret = 'fixture-secret'; let providerOrders = 0;
    globalThis.fetch = async (url, init) => {
      if (String(url) === 'https://api.razorpay.com/v1/orders') {
        providerOrders++; const body = JSON.parse(init.body);
        assert.equal(body.currency, 'INR'); assert.equal(body.amount, 2000);
        return new Response(JSON.stringify({ id: 'order_created_fixture', amount: body.amount, currency: 'INR' }), { status: 200 });
      }
      return originalFetch(url, init);
    };
    const onlineBody = { requestId: randomUUID(), amount: 20, method: 'online' };
    const createdOnline = await call(salesperson, `/sales/${sale.data._id}/payments`, 'POST', onlineBody);
    assert.equal(createdOnline.status, 201); assert.equal(createdOnline.data.checkout.order_id, 'order_created_fixture');
    assert.equal(createdOnline.data.payment.status, 'pending'); assert.equal(JSON.stringify(createdOnline.data).includes('fixture-secret'), false);
    assert.equal((await call(salesperson, `/sales/${sale.data._id}/payments`, 'POST', onlineBody)).status, 201); assert.equal(providerOrders, 1);
    assert.equal((await call(admin, `/payments/${createdOnline.data.payment._id}/checkout`)).status, 200);
    assert.equal((await call(other, `/payments/${createdOnline.data.payment._id}/checkout`)).status, 404);
    globalThis.fetch = originalFetch;
    await Payment.updateMany({}, { $set: { paidAt: new Date('2026-01-10T12:00:00Z') } });
    const future = await revenue({ from: '2026-02-01', to: '2026-12-31' });
    assert.equal(future.totals.confirmed, 0); assert.equal(future.totals.refunds, 42500); assert.equal(future.totals.netRevenue, -42500);
    assert.equal((await call(salesperson, '/sales')).data.items[0].customerId.name, 'Payment workshop');
    const registered = await Customer.create({ name: 'Existing machine customer', mobile: '9000000099', address: 'Existing site', machine: new mongoose.Types.ObjectId(), serialNumber: 'EXISTING-1' });
    const options = await call(salesperson, '/payment-options'); assert.ok(options.data.customers.some(c => c._id === customer.id && c.recordType === 'crm')); assert.ok(options.data.customers.some(c => c._id === registered.id && c.recordType === 'registered'));
    const existingSale = await call(salesperson, '/sales', 'POST', { requestId: randomUUID(), customerId: registered.id, customerType: 'registered', product: 'Existing customer sale', totalAmount: 100 }); assert.equal(existingSale.status, 201); assert.equal(existingSale.data.customerModel, 'Customer');
    const listed = await call(salesperson, '/sales'); assert.equal(listed.data.items.find(s => s._id === existingSale.data._id).customerId.name, registered.name);
    assert.equal(listed.data.total, 2);
    const exportResponse = await fetch(base + '/sales/export.xlsx', { headers: { Authorization: `Bearer ${jwt.sign({ id: admin.id, role: 'admin' }, config.jwtSecret)}` } });
    assert.equal(exportResponse.status, 200);
    assert.match(exportResponse.headers.get('content-type'), /spreadsheetml\.sheet/);
    const salesWorkbook = new ExcelJS.Workbook(); await salesWorkbook.xlsx.load(Buffer.from(await exportResponse.arrayBuffer()));
    assert.equal(salesWorkbook.getWorksheet('Sales').rowCount, 3);
    const exportedCustomers = salesWorkbook.getWorksheet('Sales').getColumn(2).values;
    assert.ok(exportedCustomers.includes('Payment workshop'));
    assert.ok(exportedCustomers.includes('Existing machine customer'));
    assert.equal(salesWorkbook.getWorksheet('Payments').rowCount > 1, true);
    const ownExport = await fetch(base + '/sales/export.xlsx', { headers: { Authorization: `Bearer ${jwt.sign({ id: salesperson.id, role: 'sales' }, config.jwtSecret)}` } });
    const ownWorkbook = new ExcelJS.Workbook(); await ownWorkbook.xlsx.load(Buffer.from(await ownExport.arrayBuffer()));
    assert.equal(ownWorkbook.getWorksheet('Sales').rowCount, 3);

  } finally { globalThis.fetch = originalFetch; config.razorpayWebhookSecret = oldSecret; config.razorpayKeyId = oldKey; config.razorpayKeySecret = oldKeySecret; if (server) await new Promise(r => server.close(r)); await mongoose.disconnect(); await mongo.stop(); }
});
