import { productData, cataloguePrice } from './product-data.js';
import productImport from './product-import.js';
import { orderTransactionsAvailable, orderDatabaseMessage } from './order-support.js';
import { customerValidators } from './customer-validation.js';
import { point } from './customer-location.js';
import { customerChange } from './customer-history.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { body, param } from 'express-validator';
import { authenticate, asyncHandler, validate } from './middleware.js';
import { User, Machine, Customer } from './models.js';
import { SalesCustomer, Product, Quotation, SalesOrder, SalesAudit, SalesRole } from './sales-models.js';
import { calculate, transitions } from './sales-domain.js';
import { config } from './config.js';
const router = Router();
router.use('/products/import', productImport);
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
router.get('/access', asyncHandler(async (req, res) => { const role = await SalesRole.findOne({ name: req.salesUser.role }); res.json({ ...(req.salesUser.role === 'admin' ? { orderConversionAvailable: await orderTransactionsAvailable() } : {}), role: req.salesUser.role, permissions: req.salesUser.role === 'admin' ? ['view', 'create', 'edit', 'approve', 'export'] : [...new Set([...(role?.permissions || ['view', 'create', 'edit', 'export']), 'create'])] }); }));
router.get('/customers', permit('view'), asyncHandler(async (_req, res) => res.json({ items: await SalesCustomer.find({ deletedAt: null }).select('-changeHistory').sort({ createdAt: -1 }) })));
const cv = [...customerValidators(), validate];
function customerData(req) {
  const fields = ['name', 'mobile', 'address', 'ownerName', 'managerName', 'managerMobile', 'source', 'location', 'competitorBrands'];
  if (req.salesUser.role === 'admin') fields.push('grade', 'creditDays', 'creditLimit');
  return Object.fromEntries(fields.filter(k => req.body[k] !== undefined).map(k => [k, req.body[k]]));
}
router.post('/customers', cv, asyncHandler(async (req, res) => {
  const data = customerData(req);
  if ((req.salesUser.role === 'sales' || data.location) && !point(data.location)) throw fail('Capture the customer location or enter both valid latitude and longitude before adding this customer.');
  const created = customerChange({}, data, req.salesUser);
  const record = await SalesCustomer.create({ ...data, createdBy: req.user.id, createdByName: req.salesUser.name, lastEditedBy: req.salesUser.name, lastEditedAt: created.at, changeHistory: [created] });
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
router.get('/products', permit('view'), asyncHandler(async (req, res) => {
  const filter = { active: true }; if (req.query.search) filter.$text = { $search: String(req.query.search).slice(0, 100) };
  res.json({ items: await Product.find(filter).limit(100).sort({ name: 1 }) });
}));
router.post('/products', admin, asyncHandler(async (req, res) => {
  const record = await Product.create(productData(req.body));
  await audit(req, 'product', record, 'create'); res.status(201).json(record);
}));
router.patch('/products/:id', admin, id, asyncHandler(async (req, res) => {
  const before = await Product.findById(req.params.id).lean();
  if (!before) throw fail('Product not found.', 404);
  if (!req.body.updatedAt) throw fail('Reload the product before editing.', 409);
  const values = productData(req.body);
  if (values.itemType !== (before.itemType || 'product')) throw fail('Item type cannot be changed after creation. Create a separate item.', 409);
  const record = await Product.findOneAndUpdate({ _id: req.params.id, updatedAt: req.body.updatedAt }, { $set: values }, { new: true, runValidators: true });
  if (!record) throw fail('Product changed. Reload before editing stock or prices.', 409);
  await audit(req, 'product', record, 'edit', before); res.json(record);
}));
router.get('/quotations', permit('view'), asyncHandler(async (req, res) => {
  let filter = {};
  if (req.salesUser.role !== 'admin') { const admins = await User.find({ role: 'admin' }).distinct('_id'); filter = { $or: [{ salesperson: req.user.id }, { createdByRole: 'admin' }, { createdByRole: { $exists: false }, salesperson: { $in: admins } }] }; }
  res.json({ items: await Quotation.find({ ...filter, deletedAt: null }).sort({ createdAt: -1 }).limit(200) });
}));
router.post('/quotations', [body('clientId').isUUID(), body('customer').isMongoId(), body('customerType').optional().isIn(['crm', 'registered']), body('validUntil').isISO8601(), body('terms').isLength({ max: 4000 }), validate], asyncHandler(async (req, res) => {
  const existing = await Quotation.findOne({ salesperson: req.user.id, clientId: req.body.clientId }); if (existing) { if (existing.deletedAt) throw fail('This quotation was deleted. Start a new quotation.', 409); return res.json(existing); }
  const customerType = req.body.customerType || 'crm';
  const CustomerModel = customerType === 'registered' ? Customer : SalesCustomer;
  const customer = await CustomerModel.findOne({ _id: req.body.customer, deletedAt: null }); if (!customer) throw fail('Select an existing active customer.');
  if (new Date(req.body.validUntil) < new Date()) throw fail('Validity must be in the future.');
  if (!Array.isArray(req.body.items) || !req.body.items.length || req.body.items.length > 100) throw fail('Add 1–100 products.');
  const lines = [];
  for (const item of req.body.items) {
    if (!mongoose.isValidObjectId(item.product)) throw fail('Invalid product.');
    const p = await Product.findOne({ _id: item.product, active: true });
    if (!p || (p.itemType !== 'service' && p.stock < item.quantity)) throw fail('Insufficient stock. Review the product master.');
    lines.push({ product: String(p._id), itemType: p.itemType || 'product', name: p.name, make: p.make, model: p.model, specifications: p.specifications, quantity: item.quantity, unitPrice: cataloguePrice(p, item.quantity), tax: p.tax, discount: item.discount });
  }
  let totals; try { totals = calculate(lines); } catch (error) { throw fail(error.message); }
  const record = await Quotation.create({ createdByRole: req.salesUser.role, number: `VR1-${randomUUID().slice(0, 8).toUpperCase()}`, clientId: req.body.clientId, salesperson: req.user.id, salespersonSnapshot: { name: req.salesUser.name, email: req.salesUser.email }, customer: customer._id, customerType, customerModel: CustomerModel.modelName, customerSnapshot: customer.toObject(), items: totals.items, totals: { ...totals, items: undefined }, validUntil: req.body.validUntil, terms: req.body.terms });
  await audit(req, 'quotation', record, 'create'); res.status(201).json(record);
}));
router.delete('/quotations/:id', admin, id, [body('version').isInt({ min: 1 }), validate], asyncHandler(async (req, res) => {
  await mongoose.connection.transaction(async session => {
    const quote = await Quotation.findOne({ _id: req.params.id, deletedAt: null }).session(session);
    if (!quote) throw fail('Quotation not found.', 404);
    if (quote.status === 'Converted to Order' || await SalesOrder.exists({ quotation: quote._id }).session(session)) throw fail('Quotations linked to an order cannot be deleted.', 409);
    if (quote.version !== Number(req.body.version)) throw fail('Quotation changed. Reload before deleting.', 409);
    const before = quote.toObject(); quote.deletedAt = new Date(); quote.deletedBy = req.user.id; quote.version += 1;
    await quote.save({ session }); await audit(req, 'quotation', quote, 'delete', before, session);
  });
  res.json({ message: 'Quotation deleted.' });
}));
router.patch('/quotations/:id/status', admin, id, asyncHandler(async (req, res) => {
  const quote = await Quotation.findOne({ _id: req.params.id, deletedAt: null, ...scope(req) }); if (!quote) throw fail('Quotation not found.', 404);
  if (!transitions[quote.status].includes(req.body.status) || req.body.status === 'Converted to Order') throw fail('Invalid status transition.');
  if (new Date(quote.validUntil) < new Date() && req.body.status !== 'Expired') throw fail('Quotation expired.');
  const before = quote.toObject();
  const record = await Quotation.findOneAndUpdate({ _id: quote._id, deletedAt: null, version: req.body.version, status: quote.status }, { $set: { status: req.body.status }, $inc: { version: 1 } }, { new: true });
  if (!record) throw fail('Quotation changed. Reload before retrying.', 409);
  await audit(req, 'quotation', record, 'status', before); res.json(record);
}));
async function createQuotationOrder(req, approve = false) {
  const existingOrder = await SalesOrder.findOne({ quotation: req.params.id });
  if (existingOrder) return existingOrder;
  if (!await orderTransactionsAvailable()) throw fail(orderDatabaseMessage, 503);
  let order;
  await mongoose.connection.transaction(async session => {
    const quote = await Quotation.findOne({ _id: req.params.id, deletedAt: null, ...scope(req) }).session(session); if (!quote) throw fail('Quotation not found.', 404);
    order = await SalesOrder.findOne({ quotation: quote._id }).session(session); if (order) return;
    if ((approve ? !['Draft', 'Sent', 'Accepted'].includes(quote.status) : quote.status !== 'Accepted') || new Date(quote.validUntil) < new Date()) throw fail('Only an active, unexpired quotation can be approved and ordered.', 409);
    const beforeApproval = quote.toObject();
    const newlyApproved = approve && !quote.approvedBy;
    if (approve) { quote.approvedBy = quote.approvedBy || req.user.id; quote.status = 'Accepted'; }
    const CustomerModel = quote.customerType === 'registered' ? Customer : SalesCustomer;
    const c = await CustomerModel.findOne({ _id: quote.customer, deletedAt: null }).session(session);
    if (!c) throw fail('Customer is no longer active. Select an active customer before creating an order.');
    if ((quote.createdByRole === 'sales' || c.grade === 'C' || quote.totals.total / 100 > c.creditLimit && c.creditDays > 0) && !quote.approvedBy) throw fail('Credit policy requires admin approval.', 403);
    const machines = [];
    for (const item of quote.items) {
      if (item.itemType === 'service') continue;
      const p = await Product.findOneAndUpdate({ _id: item.product, active: true, stock: { $gte: item.quantity } }, { $inc: { stock: -item.quantity } }, { new: true, session });
      if (!p) throw fail(`Insufficient stock for ${item.name}.`, 409);
      for (let i = 0; i < item.quantity; i++) {
        const machineCode = randomUUID().replaceAll('-', '').toUpperCase();
        const [m] = await Machine.create([{ machineCode, qrUrl: `${config.publicUrl}/m/${machineCode}`, productType: item.name, model: item.model, ...(quote.customerType === 'registered' ? { registeredCustomer: quote.customer } : { salesCustomer: quote.customer }), salesperson: quote.salesperson, quotation: quote._id }], { session }); machines.push(m._id);
      }
    }
    [order] = await SalesOrder.create([{ number: `SO-${quote.number}`, quotation: quote._id, customer: quote.customer, customerType: quote.customerType || 'crm', customerModel: CustomerModel.modelName, salesperson: quote.salesperson, machines, status: machines.length ? 'Awaiting installation' : 'Service order created', total: quote.totals.total }], { session });
    quote.status = 'Converted to Order'; quote.version++; await quote.save({ session });
    if (newlyApproved) await audit(req, 'quotation', quote, 'approve', beforeApproval, session);
    await audit(req, 'order', order, 'create', null, session); await audit(req, 'quotation', quote, 'convert', null, session);
  });
  return order;
}
router.post('/quotations/:id/approve', admin, id, asyncHandler(async (req, res) => {
  const order = await createQuotationOrder(req, true);
  const quote = await Quotation.findById(req.params.id);
  res.json({ ...quote.toJSON(), orderId: order.id });
}));
router.post('/quotations/:id/order', admin, id, asyncHandler(async (req, res) => res.status(201).json(await createQuotationOrder(req))));
router.get('/orders', admin, asyncHandler(async (req, res) => {
  const orders = await SalesOrder.find(scope(req)).sort({ createdAt: -1 }).limit(200);
  const expected = new Map(orders.map(order => [order.id, order.machines.length]));
  await SalesOrder.populate(orders, [{ path: 'machines' }, { path: 'customer' }]);
  res.json({ items: orders.map(order => ({ ...order.toJSON(), missingMachineCount: expected.get(order.id) - order.machines.length })) });
}));
router.get('/roles', admin, asyncHandler(async (_req, res) => res.json({ items: await SalesRole.find() })));
router.put('/roles/sales', admin, [body('permissions').isArray(), body('permissions.*').isIn(['view', 'create', 'edit', 'approve', 'export']), validate], asyncHandler(async (req, res) => {
  const role = await SalesRole.findOneAndUpdate({ name: 'sales' }, { permissions: req.body.permissions }, { upsert: true, new: true }); await audit(req, 'role', role, 'permissions'); res.json(role);
}));
router.get('/audit', admin, asyncHandler(async (_req, res) => res.json({ items: await SalesAudit.find().sort({ createdAt: -1 }).limit(100).populate('actor', 'name') })));
export default router;
