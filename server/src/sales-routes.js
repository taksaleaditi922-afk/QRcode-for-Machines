import { customerChange } from './customer-history.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { body, param } from 'express-validator';
import { authenticate, asyncHandler, validate } from './middleware.js';
import { User, Machine } from './models.js';
import { SalesCustomer, Product, Quotation, SalesOrder, SalesAudit, SalesRole } from './sales-models.js';
import { calculate, transitions } from './sales-domain.js';
import { config } from './config.js';
const router = Router();
const fail = (message, status = 422) => Object.assign(new Error(message), { status });
const audit = (req, entity, record, action, before = null, session = null) => SalesAudit.create([{ entity, entityId: String(record._id), actor: req.user.id, action, before, after: record.toObject() }], { session });
router.use(authenticate, asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  if (!user || !['admin', 'sales'].includes(user.role)) throw fail('Sales access required.', 403);
  req.salesUser = user; next();
}));
const permit = action => asyncHandler(async (req, res, next) => {
  const role = await SalesRole.findOne({ name: req.salesUser.role });
  if (req.salesUser.role !== 'admin' && !(role?.permissions || ['view', 'create', 'edit', 'export']).includes(action)) throw fail(`Missing sales.${action} permission.`, 403);
  next();
});
const admin = (req, _res, next) => req.salesUser.role === 'admin' ? next() : next(fail('Admin required.', 403));
const scope = req => req.salesUser.role === 'admin' ? {} : { salesperson: req.user.id };
const id = [param('id').isMongoId(), validate];
router.get('/access', asyncHandler(async (req, res) => { const role = await SalesRole.findOne({ name: req.salesUser.role }); res.json({ role: req.salesUser.role, permissions: req.salesUser.role === 'admin' ? ['view', 'create', 'edit', 'approve', 'export'] : role?.permissions || ['view', 'create', 'edit', 'export'] }); }));
router.get('/customers', permit('view'), asyncHandler(async (_req, res) => res.json({ items: await SalesCustomer.find({ deletedAt: null }).select('-changeHistory').sort({ createdAt: -1 }) })));
const cv = [body('name').trim().isLength({ min: 2, max: 150 }), body('mobile').matches(/^\+?[\d\s-]{10,16}$/), body('address').trim().isLength({ min: 5, max: 1000 }), body('source').isIn(['Visit', 'Phone']), body('grade').isIn(['A', 'B', 'C']), body('creditDays').isInt({ min: 0, max: 365 }), body('creditLimit').isFloat({ min: 0, max: 100000000 }), body('location.latitude').optional().isFloat({ min: -90, max: 90 }), body('location.longitude').optional().isFloat({ min: -180, max: 180 }), validate];
function customerData(req) {
  const fields = ['name', 'mobile', 'address', 'ownerName', 'managerName', 'managerMobile', 'source', 'location', 'competitorBrands'];
  if (req.salesUser.role === 'admin') fields.push('grade', 'creditDays', 'creditLimit');
  return Object.fromEntries(fields.filter(k => req.body[k] !== undefined).map(k => [k, req.body[k]]));
}
router.post('/customers', admin, cv, asyncHandler(async (req, res) => {
  const record = await SalesCustomer.create({ ...customerData(req), createdBy: req.user.id });
  await audit(req, 'customer', record, 'create'); res.status(201).json(record);
}));
router.patch('/customers/:id', permit('edit'), id, cv, asyncHandler(async (req, res) => {
  const original = await SalesCustomer.findOne({ _id: req.params.id, deletedAt: null });
  if (!original) throw fail('Customer not found.', 404);
  const before = original.toObject();
  const history = customerChange(before, customerData(req), req.salesUser);
  const record = await SalesCustomer.findOneAndUpdate({ _id: req.params.id, deletedAt: null, version: req.body.version }, { $set: { ...customerData(req), lastEditedBy: req.salesUser.name, lastEditedAt: history.at }, $inc: { version: 1 }, $push: { changeHistory: history } }, { new: true, runValidators: true });
  if (!record) throw fail('Customer changed. Reload and review changes.', 409);
  await audit(req, 'customer', record, 'edit', before); res.json(record);
}));
router.get('/products', admin, asyncHandler(async (req, res) => {
  const filter = { active: true }; if (req.query.search) filter.$text = { $search: String(req.query.search).slice(0, 100) };
  res.json({ items: await Product.find(filter).limit(100).sort({ name: 1 }) });
}));
router.post('/products', admin, [body('name').trim().notEmpty(), body('make').trim().notEmpty(), body('model').trim().notEmpty(), body('price').isFloat({ min: 0 }), body('stock').isInt({ min: 0 }), body('tax').isFloat({ min: 0, max: 100 }), validate], asyncHandler(async (req, res) => {
  const record = await Product.create(Object.fromEntries(['name', 'make', 'model', 'specifications', 'price', 'stock', 'tax'].map(k => [k, req.body[k]])));
  await audit(req, 'product', record, 'create'); res.status(201).json(record);
}));
router.patch('/products/:id', admin, id, [body('name').trim().notEmpty(), body('make').trim().notEmpty(), body('model').trim().notEmpty(), body('price').isFloat({ min: 0 }), body('stock').isInt({ min: 0 }), body('tax').isFloat({ min: 0, max: 100 }), validate], asyncHandler(async (req, res) => {
  const before = await Product.findById(req.params.id).lean();
  const values = Object.fromEntries(['name', 'make', 'model', 'specifications', 'price', 'stock', 'tax'].map(k => [k, req.body[k]]));
  const record = await Product.findOneAndUpdate({ _id: req.params.id, updatedAt: req.body.updatedAt }, { $set: values }, { new: true, runValidators: true });
  if (!record) throw fail('Product changed. Reload before editing stock or prices.', 409);
  await audit(req, 'product', record, 'edit', before); res.json(record);
}));
router.get('/quotations', admin, asyncHandler(async (req, res) => res.json({ items: await Quotation.find(scope(req)).sort({ createdAt: -1 }).limit(200) })));
router.post('/quotations', admin, [body('clientId').isUUID(), body('customer').isMongoId(), body('validUntil').isISO8601(), body('terms').isLength({ max: 4000 }), validate], asyncHandler(async (req, res) => {
  const existing = await Quotation.findOne({ salesperson: req.user.id, clientId: req.body.clientId }); if (existing) return res.json(existing);
  const customer = await SalesCustomer.findOne({ _id: req.body.customer, deletedAt: null }); if (!customer) throw fail('Select a registered customer.');
  if (new Date(req.body.validUntil) < new Date()) throw fail('Validity must be in the future.');
  if (!Array.isArray(req.body.items) || !req.body.items.length || req.body.items.length > 100) throw fail('Add 1–100 products.');
  const lines = [];
  for (const item of req.body.items) {
    if (!mongoose.isValidObjectId(item.product)) throw fail('Invalid product.');
    const p = await Product.findOne({ _id: item.product, active: true });
    if (!p || p.stock < item.quantity) throw fail('Insufficient stock. Review the product master.');
    lines.push({ product: String(p._id), name: p.name, make: p.make, model: p.model, specifications: p.specifications, quantity: item.quantity, unitPrice: p.price, tax: p.tax, discount: item.discount });
  }
  let totals; try { totals = calculate(lines); } catch (error) { throw fail(error.message); }
  const record = await Quotation.create({ createdByRole: req.salesUser.role, number: `VR1-${randomUUID().slice(0, 8).toUpperCase()}`, clientId: req.body.clientId, salesperson: req.user.id, salespersonSnapshot: { name: req.salesUser.name, email: req.salesUser.email }, customer: customer._id, customerSnapshot: customer.toObject(), items: totals.items, totals: { ...totals, items: undefined }, validUntil: req.body.validUntil, terms: req.body.terms });
  await audit(req, 'quotation', record, 'create'); res.status(201).json(record);
}));
router.patch('/quotations/:id/status', admin, id, asyncHandler(async (req, res) => {
  const quote = await Quotation.findOne({ _id: req.params.id, ...scope(req) }); if (!quote) throw fail('Quotation not found.', 404);
  if (!transitions[quote.status].includes(req.body.status) || req.body.status === 'Converted to Order') throw fail('Invalid status transition.');
  if (new Date(quote.validUntil) < new Date() && req.body.status !== 'Expired') throw fail('Quotation expired.');
  const before = quote.toObject();
  const record = await Quotation.findOneAndUpdate({ _id: quote._id, version: req.body.version, status: quote.status }, { $set: { status: req.body.status }, $inc: { version: 1 } }, { new: true });
  if (!record) throw fail('Quotation changed. Reload before retrying.', 409);
  await audit(req, 'quotation', record, 'status', before); res.json(record);
}));
router.post('/quotations/:id/approve', admin, id, asyncHandler(async (req, res) => {
  const record = await Quotation.findByIdAndUpdate(req.params.id, { $set: { approvedBy: req.user.id }, $inc: { version: 1 } }, { new: true });
  if (!record) throw fail('Quotation not found.', 404); await audit(req, 'quotation', record, 'approve'); res.json(record);
}));
router.post('/quotations/:id/order', admin, id, asyncHandler(async (req, res) => {
  let order;
  await mongoose.connection.transaction(async session => {
    const quote = await Quotation.findOne({ _id: req.params.id, ...scope(req) }).session(session); if (!quote) throw fail('Quotation not found.', 404);
    order = await SalesOrder.findOne({ quotation: quote._id }).session(session); if (order) return;
    if (quote.status !== 'Accepted' || new Date(quote.validUntil) < new Date()) throw fail('An accepted, unexpired quotation is required.');
    const c = await SalesCustomer.findById(quote.customer).session(session);
    if ((c.grade === 'C' || quote.totals.total / 100 > c.creditLimit && c.creditDays > 0) && !quote.approvedBy) throw fail('Credit policy requires admin approval.', 403);
    const machines = [];
    for (const item of quote.items) {
      const p = await Product.findOneAndUpdate({ _id: item.product, active: true, stock: { $gte: item.quantity } }, { $inc: { stock: -item.quantity } }, { new: true, session });
      if (!p) throw fail(`Insufficient stock for ${item.name}.`, 409);
      for (let i = 0; i < item.quantity; i++) {
        const machineCode = randomUUID().replaceAll('-', '').toUpperCase();
        const [m] = await Machine.create([{ machineCode, qrUrl: `${config.publicUrl}/m/${machineCode}`, productType: item.name, model: item.model, salesCustomer: quote.customer, salesperson: quote.salesperson, quotation: quote._id }], { session }); machines.push(m._id);
      }
    }
    [order] = await SalesOrder.create([{ number: `SO-${quote.number}`, quotation: quote._id, customer: quote.customer, salesperson: quote.salesperson, machines, total: quote.totals.total }], { session });
    quote.status = 'Converted to Order'; quote.version++; await quote.save({ session });
    await audit(req, 'order', order, 'create', null, session); await audit(req, 'quotation', quote, 'convert', null, session);
  }); res.status(201).json(order);
}));
router.get('/orders', admin, asyncHandler(async (req, res) => res.json({ items: await SalesOrder.find(scope(req)).populate('machines').populate('customer').sort({ createdAt: -1 }).limit(200) })));
router.get('/roles', admin, asyncHandler(async (_req, res) => res.json({ items: await SalesRole.find() })));
router.put('/roles/sales', admin, [body('permissions').isArray(), body('permissions.*').isIn(['view', 'create', 'edit', 'approve', 'export']), validate], asyncHandler(async (req, res) => {
  const role = await SalesRole.findOneAndUpdate({ name: 'sales' }, { permissions: req.body.permissions }, { upsert: true, new: true }); await audit(req, 'role', role, 'permissions'); res.json(role);
}));
router.get('/audit', admin, asyncHandler(async (_req, res) => res.json({ items: await SalesAudit.find().sort({ createdAt: -1 }).limit(100).populate('actor', 'name') })));
export default router;
