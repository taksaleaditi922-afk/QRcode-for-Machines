import { Router } from 'express';
import mongoose from 'mongoose';
import { PaymentSale, Payment } from './payment-models.js';
import { SalesCustomer } from './sales-models.js';
import { User, Customer } from './models.js';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { config } from './config.js';
import { fail, id, parse, saleInput, paymentInput, refundInput, dateFilter, signatureValid, paymentStatus } from './payment-domain.js';
const router = Router();
const admin = allowRoles('admin');
const event = (req, action, reason) => ({ action, actor: req.user.id, actorName: req.user.name, reason, at: new Date() });
const own = req => req.user.role === 'sales' ? { salespersonId: new mongoose.Types.ObjectId(req.user.id) } : {};
const ref = value => new mongoose.Types.ObjectId(parse(id, value));
async function findSale(req) { const sale = await PaymentSale.findOne({ _id: ref(req.params.id), ...own(req) }); if (!sale) throw fail('Sale not found.', 404); return sale; }
async function paid(saleId) {
  const [row] = await Payment.aggregate([{ $match: { saleId, status: { $in: ['confirmed', 'refunded'] } } }, { $group: { _id: null, amount: { $sum: { $subtract: ['$amount', { $sum: '$refunds.amount' }] } } } }]);
  return row?.amount || 0;
}
export async function revenue(query, scope = {}) {
  const rows = await Payment.aggregate([
    { $match: { ...scope, status: { $in: ['confirmed', 'refunded'] }, ...dateFilter(query) } },
    { $project: { salespersonId: 1, confirmed: '$amount', pending: { $literal: 0 }, refunds: { $literal: 0 } } },
    { $unionWith: { coll: Payment.collection.name, pipeline: [{ $match: { ...scope, status: 'pending', ...dateFilter(query, 'createdAt') } }, { $project: { salespersonId: 1, confirmed: { $literal: 0 }, pending: '$amount', refunds: { $literal: 0 } } }] } },
    { $unionWith: { coll: Payment.collection.name, pipeline: [{ $match: scope }, { $unwind: '$refunds' }, { $match: dateFilter(query, 'refunds.at') }, { $project: { salespersonId: 1, confirmed: { $literal: 0 }, pending: { $literal: 0 }, refunds: '$refunds.amount' } }] } },
    { $group: { _id: '$salespersonId', confirmed: { $sum: '$confirmed' }, pending: { $sum: '$pending' }, refunds: { $sum: '$refunds' } } },
    { $addFields: { netRevenue: { $subtract: ['$confirmed', '$refunds'] } } },
    { $lookup: { from: User.collection.name, localField: '_id', foreignField: '_id', as: 'person' } },
    { $project: { salespersonId: '$_id', name: { $ifNull: [{ $arrayElemAt: ['$person.name', 0] }, 'Former salesperson'] }, confirmed: 1, pending: 1, refunds: 1, netRevenue: 1 } }, { $sort: { name: 1 } }
  ]);
  const staff = await User.find({ role: 'sales', ...(scope.salespersonId ? { _id: scope.salespersonId } : {}) }).select('name');
  for (const person of staff) if (!rows.some(row => String(row.salespersonId) === person.id)) rows.push({ salespersonId: person._id, name: person.name, confirmed: 0, pending: 0, refunds: 0, netRevenue: 0 });
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return { rows, totals: rows.reduce((sum, row) => Object.fromEntries(Object.keys(sum).map(k => [k, sum[k] + row[k]])), { confirmed: 0, pending: 0, refunds: 0, netRevenue: 0 }) };
}

export async function addRefund(payment, data, actor) {
  const previous = payment.refunds.find(r => r.refundId === data.requestId);
  if (previous) { if (previous.amount !== data.amount || previous.reason !== data.reason) throw fail('Refund request ID was already used.', 409); return payment; }
  const updated = await Payment.findOneAndUpdate({ _id: payment._id, status: { $in: ['confirmed', 'refunded'] }, 'refunds.refundId': { $ne: data.requestId }, $expr: { $lte: [{ $add: [{ $sum: '$refunds.amount' }, data.amount] }, '$amount'] } }, [
    { $set: { status: { $cond: [{ $eq: [{ $add: [{ $sum: '$refunds.amount' }, data.amount] }, '$amount'] }, 'refunded', 'confirmed'] }, refunds: { $concatArrays: [{ $ifNull: ['$refunds', []] }, { $literal: [{ refundId: data.requestId, amount: data.amount, at: new Date(), actor, reason: data.reason }] }] }, audit: { $concatArrays: ['$audit', { $literal: [{ action: 'refunded', actor, reason: data.reason, at: new Date() }] }] } } }
  ], { new: true });
  if (!updated) { const latest = await Payment.findById(payment._id); if (latest?.refunds.some(r => r.refundId === data.requestId && r.amount === data.amount && r.reason === data.reason)) return latest; throw fail('Refund exceeds the confirmed payment balance or payment changed.', 409); }
  return updated;
}

// Mounted before express.json so the signed bytes remain unchanged.
export const paymentWebhook = asyncHandler(async (req, res) => {
  if (!config.razorpayWebhookSecret) throw fail('Payment webhook is not configured.', 503);
  if (!signatureValid(req.body, req.get('x-razorpay-signature'), config.razorpayWebhookSecret)) throw fail('Invalid webhook signature.', 401);
  let data; try { data = JSON.parse(req.body.toString('utf8')); } catch { throw fail('Invalid webhook JSON.', 400); }
  if (data.event === 'payment.captured' || data.event === 'order.paid') {
    const entity = data.payload?.payment?.entity;
    if (!entity || entity.status !== 'captured' || !entity.id || !Number.isSafeInteger(entity.amount) || entity.currency !== 'INR') throw fail('Invalid captured payment payload.');
    const payment = await Payment.findOne({ providerOrderId: entity.order_id, method: 'online' });
    if (!payment) throw fail('Payment order not found.', 404);
    if (payment.amount !== entity.amount) throw fail('Captured amount does not match the payment.', 409);
    if (payment.providerPaymentId && payment.providerPaymentId !== entity.id) throw fail('Provider payment does not match.', 409);
    await Payment.findOneAndUpdate({ _id: payment._id, status: 'pending' }, { $set: { status: 'confirmed', providerPaymentId: entity.id, paidAt: new Date() }, $push: { audit: { action: 'confirmed', actor: 'razorpay', reason: data.event, at: new Date() } } });
  } else if (data.event === 'refund.processed') {
    const entity = data.payload?.refund?.entity;
    if (!entity || entity.status !== 'processed' || !entity.id || !Number.isSafeInteger(entity.amount) || entity.amount <= 0) throw fail('Invalid refund payload.');
    const payment = await Payment.findOne({ providerPaymentId: entity.payment_id, method: 'online' });
    if (!payment) throw fail('Confirmed payment not found; retry after capture.', 409);
    await addRefund(payment, { requestId: entity.id, amount: entity.amount, reason: 'Razorpay processed refund' }, 'razorpay');
  }
  res.json({ received: true });
});

router.use(['/sales', '/payments', '/payment-options', '/admin/revenue', '/me/revenue'], authenticate, allowRoles('admin', 'sales'));
router.get('/payment-options', asyncHandler(async (req, res) => res.json({ customers: [...(await SalesCustomer.find({ deletedAt: null }).select('name mobile')).map(c => ({ ...c.toJSON(), recordType: 'crm' })), ...(await Customer.find({ deletedAt: null }).select('name mobile')).map(c => ({ ...c.toJSON(), recordType: 'registered' }))], staff: req.user.role === 'admin' ? await User.find({ role: 'sales' }).select('name') : [], onlineAvailable: Boolean(config.razorpayKeyId && config.razorpayKeySecret && config.razorpayWebhookSecret) })));
router.post('/sales', asyncHandler(async (req, res) => {
  const data = parse(saleInput, req.body); const salespersonId = req.user.role === 'admin' ? data.salespersonId : req.user.id;
  if (!salespersonId || req.user.role === 'sales' && data.salespersonId && data.salespersonId !== req.user.id) throw fail('Select the assigned salesperson.', 403);
  const CustomerModel = data.customerType === 'registered' ? Customer : SalesCustomer;
  if (!await User.exists({ _id: salespersonId, role: 'sales' }) || !await CustomerModel.exists({ _id: data.customerId, deletedAt: null })) throw fail('Active salesperson and customer required.');
  const filter = { salespersonId, requestId: data.requestId }; let sale = await PaymentSale.findOne(filter);
  if (sale && (String(sale.customerId) !== data.customerId || (sale.customerType || 'crm') !== data.customerType || sale.product !== data.product || sale.totalAmount !== data.totalAmount)) throw fail('Request ID was already used for another sale.', 409);
  if (!sale) { try { sale = await PaymentSale.create({ ...data, customerModel: CustomerModel.modelName, salespersonId, audit: [event(req, 'created')] }); } catch (e) { if (e.code === 11000) throw fail('Sale request already processed. Refresh.', 409); throw e; } }
  const netPaid = await paid(sale._id); res.status(201).json({ ...sale.toObject(), netPaid, paymentStatus: paymentStatus(sale.totalAmount, netPaid) });
}));
router.get('/sales', asyncHandler(async (req, res) => {
  const sales = await PaymentSale.find(own(req)).populate('customerId', 'name mobile').populate('salespersonId', 'name').sort({ createdAt: -1 }).limit(200);
  const balances = await Payment.aggregate([{ $match: { saleId: { $in: sales.map(s => s._id) }, status: { $in: ['pending', 'confirmed', 'refunded'] } } }, { $group: { _id: '$saleId', amount: { $sum: { $cond: [{ $in: ['$status', ['confirmed', 'refunded']] }, { $subtract: ['$amount', { $sum: '$refunds.amount' }] }, 0] } }, approvalPending: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'pending'] }, { $ne: ['$method', 'online'] }] }, '$amount', 0] } } } }]);
  const amounts = new Map(balances.map(row => [String(row._id), row.amount]));
  const pending = new Map(balances.map(row => [String(row._id), row.approvalPending]));
  const items = sales.map(sale => { const netPaid = amounts.get(sale.id) || 0; return { ...sale.toObject(), approvalPending: pending.get(sale.id) || 0, netPaid, balance: Math.max(0, sale.totalAmount - netPaid), paymentStatus: paymentStatus(sale.totalAmount, netPaid) }; }); res.json({ items });
}));
router.get('/sales/:id/payments', asyncHandler(async (req, res) => { const sale = await findSale(req); res.json({ items: await Payment.find({ saleId: sale._id }).sort({ createdAt: -1 }) }); }));
router.get('/payments/:id/checkout', asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ _id: ref(req.params.id), ...own(req), method: 'online', status: 'pending', providerOrderId: { $exists: true } });
  if (!payment) throw fail('Pending online payment not found.', 404);
  if (!config.razorpayKeyId) throw fail('Razorpay is not configured.', 503);
  res.json({ checkout: { key: config.razorpayKeyId, order_id: payment.providerOrderId, amount: payment.amount, currency: 'INR' } });
}));
router.post('/sales/:id/payments', asyncHandler(async (req, res) => {
  const sale = await findSale(req); const data = parse(paymentInput, req.body);
  if (data.amount > sale.totalAmount) throw fail('An instalment cannot exceed the sale amount.');
  let payment = await Payment.findOne({ recordedBy: req.user.id, requestId: data.requestId });
  if (payment && (String(payment.saleId) !== sale.id || payment.amount !== data.amount || payment.method !== data.method || payment.reference !== data.reference || payment.proofUrl !== data.proofUrl)) throw fail('Request ID was already used for another payment.', 409);
  if (!payment) {
    if (data.method === 'online' && !(config.razorpayKeyId && config.razorpayKeySecret && config.razorpayWebhookSecret)) throw fail('Razorpay credentials and webhook secret must be configured before online payments.', 503);
    try { payment = await Payment.create({ ...data, saleId: sale._id, salespersonId: sale.salespersonId, recordedBy: req.user.id, audit: [event(req, 'recorded')] }); } catch (e) { if (e.code === 11000) throw fail('Payment request already processed. Refresh.', 409); throw e; }
    if (data.method === 'online') {
      try {
        const response = await fetch('https://api.razorpay.com/v1/orders', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64'), 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: payment.amount, currency: 'INR', receipt: payment.id }), signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw Error('provider'); const order = await response.json();
        if (!order.id || order.amount !== payment.amount || order.currency !== 'INR') throw Error('provider');
        payment = await Payment.findByIdAndUpdate(payment._id, { $set: { providerOrderId: order.id }, $push: { audit: event(req, 'online_order_created') } }, { new: true });
      } catch { await Payment.updateOne({ _id: payment._id, status: 'pending' }, { $set: { status: 'failed' }, $push: { audit: event(req, 'online_order_failed') } }); throw fail('Could not create the online payment order. Retry with a new payment.', 502); }
    }
  }
  res.status(201).json({ payment, ...(payment.method === 'online' && payment.providerOrderId ? { checkout: { key: config.razorpayKeyId, order_id: payment.providerOrderId, amount: payment.amount, currency: 'INR' } } : {}) });
}));
router.patch('/payments/:id/confirm', admin, asyncHandler(async (req, res) => {
  const payment = await Payment.findById(ref(req.params.id)); if (!payment) throw fail('Payment not found.', 404);
  if (payment.method === 'online') throw fail('Online payments are confirmed only by the verified webhook.', 403);
  if (payment.status === 'confirmed') return res.json(payment);
  if (payment.status !== 'pending') throw fail('Only pending payments can be confirmed.', 409);
  const result = await Payment.findOneAndUpdate({ _id: payment._id, status: 'pending' }, { $set: { status: 'confirmed', paidAt: new Date() }, $push: { audit: event(req, 'confirmed') } }, { new: true });
  res.json(result || await Payment.findById(payment._id));
}));
router.patch('/payments/:id/reject', admin, asyncHandler(async (req, res) => {
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : ''; if (reason.length < 3 || reason.length > 500) throw fail('Provide a reason (3–500 characters).');
  const result = await Payment.findOneAndUpdate({ _id: ref(req.params.id), method: { $ne: 'online' }, status: 'pending' }, { $set: { status: 'failed' }, $push: { audit: event(req, 'rejected', reason) } }, { new: true });
  if (!result) throw fail('Pending offline payment not found.', 409); res.json(result);
}));
router.post('/payments/:id/refunds', admin, asyncHandler(async (req, res) => {
  const payment = await Payment.findById(ref(req.params.id)); if (!payment) throw fail('Payment not found.', 404);
  if (payment.method === 'online') throw fail('Process online refunds through Razorpay; the verified refund webhook updates this ledger.');
  res.json(await addRefund(payment, parse(refundInput, req.body), req.user.id));
}));
router.get('/admin/revenue', admin, asyncHandler(async (req, res) => res.json(await revenue(req.query))));
router.get('/me/revenue', allowRoles('sales'), asyncHandler(async (req, res) => res.json(await revenue(req.query, own(req)))));
export default router;
