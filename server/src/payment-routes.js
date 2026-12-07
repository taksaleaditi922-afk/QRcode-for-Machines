import { Router } from 'express';
import mongoose from 'mongoose';
import { PaymentSale, Payment } from './payment-models.js';
import { Product, SalesCustomer } from './sales-models.js';
import { User, Customer } from './models.js';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { config } from './config.js';
import ExcelJS from 'exceljs';
import { fail, id, parse, saleInput, paymentInput, refundInput, dateFilter, signatureValid, paymentStatus } from './payment-domain.js';
const router = Router();
const admin = allowRoles('admin');
const event = (req, action, reason) => ({ action, actor: req.user.id, actorName: req.user.name, reason, at: new Date() });
const own = req => req.user.role === 'sales' ? { salespersonId: new mongoose.Types.ObjectId(req.user.id) } : {};
const ref = value => new mongoose.Types.ObjectId(parse(id, value));
const approvalPendingExpr={$and:[{$eq:['$status','pending']},{$or:[{$ne:['$method','online']},{$ne:[{$ifNull:['$providerCapturedAt',null]},null]}]}]};
const pendingRefundAmount=(except='')=>({$sum:{$map:{input:{$filter:{input:{$ifNull:['$refundRequests',[]]},as:'request',cond:{$and:[{$eq:['$$request.status','pending']},{$ne:['$$request.requestId',except]}]}}},as:'request',in:'$$request.amount'}}});
async function findPayment(req){const payment=await Payment.findOne({_id:ref(req.params.id),...own(req)});if(!payment)throw fail('Payment not found.',404);return payment;}
async function customerBalance(sale){const payments=await Payment.find({saleId:sale._id,status:{$in:['pending','confirmed','refunded']}});const netPaid=payments.filter(payment=>['confirmed','refunded'].includes(payment.status)).reduce((sum,payment)=>sum+payment.amount-payment.refunds.reduce((total,refund)=>total+refund.amount,0),0);const awaiting=payments.filter(payment=>payment.status==='pending'&&(payment.method!=='online'||payment.providerCapturedAt)).reduce((sum,payment)=>sum+payment.amount,0);return Math.max(0,sale.totalAmount-netPaid-awaiting);}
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
    { $unionWith: { coll: Payment.collection.name, pipeline: [{ $match: { ...scope, status: { $in: ['confirmed', 'refunded'] } } }, { $unwind: '$refunds' }, { $match: dateFilter(query, 'refunds.at') }, { $project: { salespersonId: 1, confirmed: { $literal: 0 }, pending: { $literal: 0 }, refunds: '$refunds.amount' } }] } },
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
  if (previous) { if (previous.amount !== data.amount || actor !== 'razorpay' && previous.reason !== data.reason) throw fail('Refund request ID was already used.', 409); return payment; }
  const updated = await Payment.findOneAndUpdate({ _id: payment._id, ...(payment.refundRequests?.some(request=>request.requestId===data.requestId)?{refundRequests:{$elemMatch:{requestId:data.requestId,status:'pending'}}}:{}), $or: [{ status: { $in: ['confirmed', 'refunded'] } }, {status:'pending', method:'online', providerCapturedAt:{$exists:true}}], 'refunds.refundId': { $ne: data.requestId }, $expr: { $lte: [{ $add: [{ $sum: '$refunds.amount' }, data.amount, ...(actor==='razorpay'?[]:[pendingRefundAmount(data.requestId)])] }, '$amount'] } }, [
    { $set: { status: { $cond: [{ $eq: ['$status', 'pending'] }, 'pending', { $cond: [{ $eq: [{ $add: [{ $sum: '$refunds.amount' }, data.amount] }, '$amount'] }, 'refunded', 'confirmed'] }] }, refundRequests:{$map:{input:{$ifNull:['$refundRequests',[]]},as:'request',in:{$cond:[{$eq:['$$request.requestId',data.requestId]},{$mergeObjects:['$$request',{$literal:{status:'completed',reviewedBy:String(actor),reviewedAt:new Date(),reviewReason:data.reason}}]},'$$request']}}}, refunds: { $concatArrays: [{ $ifNull: ['$refunds', []] }, { $literal: [{ refundId: data.requestId, amount: data.amount, at: new Date(), actor, reason: data.reason }] }] }, audit: { $concatArrays: ['$audit', { $literal: [{ action: 'refunded', actor, reason: data.reason, at: new Date() }] }] } } }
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
    await Payment.findOneAndUpdate({ _id: payment._id, status: 'pending', providerCapturedAt: { $exists:false } }, { $set: { providerPaymentId: entity.id, providerCapturedAt: new Date() }, $push: { audit: { action: 'provider_captured_pending_approval', actor: 'razorpay', reason: data.event, at: new Date() } } });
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
router.get('/payment-options', asyncHandler(async (req, res) => res.json({ customers: [...(await SalesCustomer.find({ deletedAt: null }).select('name mobile')).map(c => ({ ...c.toJSON(), recordType: 'crm' })), ...(await Customer.find({ deletedAt: null }).select('name mobile')).map(c => ({ ...c.toJSON(), recordType: 'registered' }))], products: await Product.find({ active: true, itemType: { $ne: 'service' } }).select('name make model itemCode').sort({ name: 1, model: 1 }).lean(), staff: req.user.role === 'admin' ? await User.find({ role: { $in: ['admin', 'sales'] }, deletedAt: null, active: { $ne: false } }).select('name role').sort({ name: 1 }) : [], onlineAvailable: Boolean(config.razorpayKeyId && config.razorpayKeySecret && config.razorpayWebhookSecret) })));
router.post('/sales', asyncHandler(async (req, res) => {
  const data = parse(saleInput, req.body); const salespersonId = req.user.role === 'admin' ? data.salespersonId : req.user.id;
  if (!salespersonId || req.user.role === 'sales' && data.salespersonId && data.salespersonId !== req.user.id) throw fail('Select the person responsible for this sale.', 403);
  const CustomerModel = data.customerType === 'registered' ? Customer : SalesCustomer;
  if (!await User.exists({ _id: salespersonId, role: req.user.role === 'admin' ? { $in: ['admin', 'sales'] } : 'sales', deletedAt: null, active: { $ne: false } }) || !await CustomerModel.exists({ _id: data.customerId, deletedAt: null })) throw fail('Select an active admin or salesperson and an active customer.');
  const filter = { salespersonId, requestId: data.requestId }; let sale = await PaymentSale.findOne(filter);
  if (sale && (String(sale.customerId) !== data.customerId || (sale.customerType || 'crm') !== data.customerType || (data.productId ? String(sale.productId) !== data.productId : sale.product !== data.product || Boolean(sale.productId)) || sale.totalAmount !== data.totalAmount)) throw fail('Request ID was already used for another sale.', 409);
  if (!sale) {
    if (data.productId) {
      const product = await Product.findOne({ _id: data.productId, active: true, itemType: { $ne: 'service' } }).select('name make model').lean();
      if (!product) throw fail('Select an active product from Product Master.');
      data.product = [product.name, product.make, product.model].filter(Boolean).join(' · ').slice(0, 500);
    }
    try { sale = await PaymentSale.create({ ...data, customerModel: CustomerModel.modelName, salespersonId, audit: [event(req, 'created')] }); } catch (e) { if (e.code === 11000) throw fail('Sale request already processed. Refresh.', 409); throw e; } }
  const netPaid = await paid(sale._id); res.status(201).json({ ...sale.toObject(), netPaid, paymentStatus: paymentStatus(sale.totalAmount, netPaid) });
}));
router.get('/sales', asyncHandler(async (req, res) => {
  const saleFilter = own(req);
  const [sales, total] = await Promise.all([
    PaymentSale.find(saleFilter).populate('customerId', 'name mobile openingBalance openingBalanceDate').populate('salespersonId', 'name').sort({ createdAt: -1 }).limit(200),
    PaymentSale.countDocuments(saleFilter)
  ]);
  const balances = await Payment.aggregate([{ $match: { saleId: { $in: sales.map(s => s._id) }, status: { $in: ['pending', 'confirmed', 'refunded'] } } }, { $group: { _id: '$saleId', amount: { $sum: { $cond: [{ $in: ['$status', ['confirmed', 'refunded']] }, { $subtract: ['$amount', { $sum: '$refunds.amount' }] }, 0] } }, approvalPending: { $sum: { $cond: [approvalPendingExpr, '$amount', 0] } } } }]);
  const amounts = new Map(balances.map(row => [String(row._id), row.amount]));
  const pending = new Map(balances.map(row => [String(row._id), row.approvalPending]));
  const items = sales.map(sale => { const netPaid = amounts.get(sale.id) || 0; return { ...sale.toObject(), customerPending:Math.max(0,sale.totalAmount-netPaid-(pending.get(sale.id)||0)), approvalPending: pending.get(sale.id) || 0, netPaid, balance: Math.max(0, sale.totalAmount - netPaid), paymentStatus: paymentStatus(sale.totalAmount, netPaid) }; }); res.json({ items, total });
}));
router.get('/sales/export.xlsx', asyncHandler(async (req, res) => {
  const saleFilter = own(req);
  const count = await PaymentSale.countDocuments(saleFilter);
  if (count > 5000) throw fail('This export exceeds the 5,000-sale limit. Contact admin for a filtered export.', 413);
  const sales = await PaymentSale.find(saleFilter)
    .populate('customerId', 'name mobile')
    .populate('salespersonId', 'name')
    .sort({ createdAt: -1 });
  const saleIds = sales.map(sale => sale._id);
  const payments = await Payment.find({ saleId: { $in: saleIds } })
    .sort({ createdAt: -1 })
    .lean();
  const recorderIds = [...new Set(payments.map(payment => String(payment.recordedBy)).filter(Boolean))];
  const recorders = await User.find({ _id: { $in: recorderIds } }).select('name').lean();
  const recorderNames = new Map(recorders.map(user => [String(user._id), user.name]));
  const paymentTotals = await Payment.aggregate([
    { $match: { saleId: { $in: saleIds }, status: { $in: ['confirmed', 'refunded'] } } },
    { $group: { _id: '$saleId', amount: { $sum: { $subtract: ['$amount', { $sum: '$refunds.amount' }] } } } }
  ]);
  const paidBySale = new Map(paymentTotals.map(row => [String(row._id), row.amount]));
  const paymentAmounts = await Payment.aggregate([
    { $match: { saleId: { $in: saleIds }, status: { $in: ['pending', 'confirmed', 'refunded'] } } },
    { $group: { _id: '$saleId', amount: { $sum: { $cond: [{ $in: ['$status', ['confirmed', 'refunded']] }, { $subtract: ['$amount', { $sum: '$refunds.amount' }] }, 0] } }, approvalPending: { $sum: { $cond: [approvalPendingExpr, '$amount', 0] } } } }
  ]);
  const totalBySale = new Map(paymentAmounts.map(row => [String(row._id), row]));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'QR Machine Care';
  const saleSheet = workbook.addWorksheet('Sales', { views: [{ state: 'frozen', ySplit: 1 }] });
  saleSheet.columns = [
    { header: 'Sale date', key: 'date', width: 22 },
    { header: 'Customer', key: 'customer', width: 26 },
    { header: 'Customer mobile', key: 'mobile', width: 18 },
    { header: 'Customer type', key: 'customerType', width: 18 },
    { header: 'Product / description', key: 'product', width: 36 },
    { header: 'Salesperson', key: 'salesperson', width: 22 },
    { header: 'Total (INR)', key: 'total', width: 16 },
    { header: 'Paid (INR)', key: 'paid', width: 16 },
    { header: 'Balance (INR)', key: 'balance', width: 16 },
    { header: 'Pending verification (INR)', key: 'pending', width: 24 },
    { header: 'Payment status', key: 'status', width: 20 }
  ];
  for (const sale of sales) {
    const netPaid = paidBySale.get(String(sale._id)) || 0;
    const amounts = totalBySale.get(String(sale._id));
    saleSheet.addRow({
      date: sale.createdAt,
      customer: sale.customerId?.name || 'Customer',
      mobile: sale.customerId?.mobile || '',
      customerType: sale.customerType || 'crm',
      product: sale.product,
      salesperson: sale.salespersonId?.name || '',
      total: sale.totalAmount / 100,
      paid: netPaid / 100,
      balance: Math.max(0, sale.totalAmount - netPaid) / 100,
      pending: (amounts?.approvalPending || 0) / 100,
      status: paymentStatus(sale.totalAmount, netPaid)
    });
  }
  const paymentSheet = workbook.addWorksheet('Payments', { views: [{ state: 'frozen', ySplit: 1 }] });
  paymentSheet.columns = [
    { header: 'Payment date', key: 'date', width: 22 },
    { header: 'Customer', key: 'customer', width: 26 },
    { header: 'Product / sale', key: 'product', width: 34 },
    { header: 'Salesperson', key: 'salesperson', width: 22 },
    { header: 'Amount (INR)', key: 'amount', width: 16 },
    { header: 'Refunded (INR)', key: 'refunded', width: 16 },
    { header: 'Method', key: 'method', width: 18 },
    { header: 'Status', key: 'status', width: 18 },
    { header: 'Reference / UTR', key: 'reference', width: 28 },
    { header: 'Recorded by', key: 'recordedBy', width: 22 },
    { header: 'Proof image URL', key: 'proof', width: 48 },
    { header: 'Refund details', key: 'refundDetails', width: 48 }
  ];
  const saleById = new Map(sales.map(sale => [String(sale._id), sale]));
  for (const payment of payments) {
    const sale = saleById.get(String(payment.saleId));
    paymentSheet.addRow({
      date: payment.createdAt,
      customer: sale?.customerId?.name || 'Customer',
      product: sale?.product || '',
      salesperson: sale?.salespersonId?.name || '',
      amount: payment.amount / 100,
      refunded: (payment.refunds || []).reduce((sum, refund) => sum + (refund.amount || 0), 0) / 100,
      method: payment.method,
      status: payment.status,
      reference: payment.reference || '',
      recordedBy: recorderNames.get(String(payment.recordedBy)) || '',
      proof: payment.proofUrl || '',
      refundDetails: (payment.refunds || []).map(refund => `${refund.amount / 100} INR · ${refund.reason || ''}`).join('; ')
    });
  }
  for (const sheet of workbook.worksheets) {
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF145C4A' } };
  }
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="sales-ledger-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}));
router.get('/sales/:id/payments', asyncHandler(async (req, res) => { const sale = await findSale(req); res.json({ items: await Payment.find({ saleId: sale._id }).sort({ createdAt: -1 }) }); }));
router.get('/payments/:id/checkout', asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ _id: ref(req.params.id), ...own(req), method: 'online', status: 'pending', providerCapturedAt: { $exists:false }, providerOrderId: { $exists: true } });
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
  if (payment.method === 'online' && !payment.providerCapturedAt) throw fail('Wait for verified provider capture before approving this payment.', 409);
  if (payment.status === 'confirmed') return res.json(payment);
  if (payment.status !== 'pending') throw fail('Only pending payments can be confirmed.', 409);
  const result = await Payment.findOneAndUpdate({ _id: payment._id, status: 'pending' }, { $set: { status: payment.refunds.reduce((sum,refund)=>sum+refund.amount,0) >= payment.amount ? 'refunded' : 'confirmed', paidAt: new Date(), approvedBy: req.user.id, approvedAt: new Date() }, $push: { audit: event(req, 'confirmed') } }, { new: true });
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
router.post('/sales/:id/pending-payment',asyncHandler(async(req,res)=>{
  const sale=await findSale(req);
  const reason=typeof req.body.reason==='string'?req.body.reason.trim():'';
  if(reason.length<3||reason.length>500)throw fail('Add a pending-payment note (3–500 characters).');
  const expectedDate=req.body.expectedDate||'';
  if(expectedDate)dateFilter({from:expectedDate});
  const amount=await customerBalance(sale);if(!amount)throw fail('There is no unpaid customer amount to follow up. Submitted payments are awaiting admin approval.',409);
  const pendingPayment={reason,expectedDate,amount,recordedBy:req.user.id,recordedByName:req.user.name,recordedAt:new Date()};
  const saved=await PaymentSale.findOneAndUpdate({_id:sale._id,...own(req)},{$set:{pendingPayment},$push:{audit:event(req,'customer_payment_pending',reason+(expectedDate?' · Expected '+expectedDate:''))}},{new:true,runValidators:true});
  res.json({pendingPayment:saved.pendingPayment,customerPending:amount});
}));
router.post('/payments/:id/refund-requests',asyncHandler(async(req,res)=>{
  const payment=await findPayment(req),data=parse(refundInput,req.body);
  const previous=payment.refundRequests.find(request=>request.requestId===data.requestId);
  if(previous){if(previous.amount!==data.amount||previous.reason!==data.reason||String(previous.requestedBy)!==String(req.user.id))throw fail('This request ID was used for a different refund request.',409);return res.json(payment);}
  const request={...data,status:'pending',requestedBy:req.user.id,requestedByName:req.user.name,requestedAt:new Date()};
  const updated=await Payment.findOneAndUpdate({_id:payment._id,...own(req),status:'confirmed','refundRequests.requestId':{$ne:data.requestId},$expr:{$lte:[{$add:[{$sum:'$refunds.amount'},pendingRefundAmount(),data.amount]},'$amount']}},{$push:{refundRequests:request,audit:event(req,'refund_requested',data.reason)}},{new:true,runValidators:true});
  if(!updated)throw fail('The amount exceeds the available refundable balance, or the payment changed. Refresh before retrying.',409);
  res.status(201).json(updated);
}));
router.post('/payments/:id/refund-requests/:requestId/reject',admin,asyncHandler(async(req,res)=>{
  const payment=await findPayment(req),reason=typeof req.body.reason==='string'?req.body.reason.trim():'';
  if(reason.length<3||reason.length>500)throw fail('Add a decline reason (3–500 characters).');
  const updated=await Payment.findOneAndUpdate({_id:payment._id,refundRequests:{$elemMatch:{requestId:req.params.requestId,status:'pending'}}},{$set:{'refundRequests.$[request].status':'rejected','refundRequests.$[request].reviewReason':reason,'refundRequests.$[request].reviewedBy':req.user.id,'refundRequests.$[request].reviewedAt':new Date()},$push:{audit:event(req,'refund_request_rejected',reason)}},{arrayFilters:[{'request.requestId':req.params.requestId,'request.status':'pending'}],new:true,runValidators:true});
  if(!updated)throw fail('This refund request has already been reviewed. Refresh the payment.',409);res.json(updated);
}));
router.post('/payments/:id/refund-requests/:requestId/complete',admin,asyncHandler(async(req,res)=>{
  const payment=await findPayment(req),request=payment.refundRequests.find(request=>request.requestId===req.params.requestId);
  if(!request)throw fail('Refund request not found.',404);
  if(request.status==='completed')return res.json(payment);
  if(request.status!=='pending')throw fail('Only pending requests can be completed.',409);
  const reason=typeof req.body.reason==='string'?req.body.reason.trim():'';if(reason.length<3||reason.length>500)throw fail('A refund reason is required (3–500 characters).');
  if(payment.method==='online'){
    const providerRefundId=typeof req.body.providerRefundId==='string'?req.body.providerRefundId.trim():'';
    const refund=payment.refunds.find(refund=>refund.refundId===providerRefundId);
    if(!refund||refund.amount!==request.amount)throw fail('Enter the ID of a matching refund already confirmed by the payment provider.',409);
    const updated=await Payment.findOneAndUpdate({_id:payment._id,refundRequests:{$elemMatch:{requestId:request.requestId,status:'pending'}},$nor:[{refundRequests:{$elemMatch:{providerRefundId,status:'completed'}}}]},{$set:{'refundRequests.$[request].status':'completed','refundRequests.$[request].providerRefundId':providerRefundId,'refundRequests.$[request].reviewReason':reason,'refundRequests.$[request].reviewedBy':req.user.id,'refundRequests.$[request].reviewedAt':new Date(),'refunds.$[refund].reason':reason},$push:{audit:event(req,'refund_request_completed',reason)}},{arrayFilters:[{'request.requestId':request.requestId,'request.status':'pending'},{'refund.refundId':providerRefundId}],new:true,runValidators:true});
    if(!updated)throw fail('This provider refund is already linked to a completed request.',409);return res.json(updated);
  }
  if(req.body.refundCompleted!==true)throw fail('Confirm that the customer has already received this refund.');
  res.json(await addRefund(payment,{requestId:request.requestId,amount:request.amount,reason},req.user.id));
}));
router.get('/admin/revenue', admin, asyncHandler(async (req, res) => res.json(await revenue(req.query))));
router.get('/me/revenue', allowRoles('sales'), asyncHandler(async (req, res) => res.json(await revenue(req.query, own(req)))));
export default router;
