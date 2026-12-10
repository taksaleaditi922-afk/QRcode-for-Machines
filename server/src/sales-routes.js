import { placeOfSupply } from './quotation-pdf.js';
import { productClassification } from './product-categories.js';
import { SalesPolicy, currentSalesPolicy, requiresDiscountApproval } from './sales-policy.js';
import { companyQrUrl } from './company-routes.js';
import { requireDuplicateReview } from './customer-duplicates.js';
import { resolveClassification, classificationFields } from './customer-categories.js';
import { accessFor, auditDates, permissionAudit, requireAccess } from './access-control.js';
import { machineWarranty } from './machine-warranty.js';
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
import QRCode from 'qrcode';
import { authenticate, asyncHandler, validate } from './middleware.js';
import { User, Machine, Customer, Engineer, EngineerNotification } from './models.js';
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
const searchRegex = value => new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
router.get('/access', asyncHandler(async (req, res) => { const role = await SalesRole.findOne({ name: req.salesUser.role }); res.json({ ...(req.salesUser.role === 'admin' ? { orderConversionAvailable: await orderTransactionsAvailable() } : {}), role: req.salesUser.role, permissions: req.salesUser.role === 'admin' ? ['view', 'create', 'edit', 'approve', 'export'] : [...new Set([...(role?.permissions || ['view', 'create', 'edit', 'export']), 'create'])] }); }));
router.get('/discount-exceptions', admin, asyncHandler(async(_req,res)=>res.json({items:await Quotation.find({deletedAt:null,approvalRequired:true,approvedBy:{$exists:false},status:{$nin:['Rejected','Expired','Converted to Order']},validUntil:{$gte:new Date()}}).sort({createdAt:-1}).limit(100)})));
router.post('/quotations/:id/discount-approval', admin, id, [body('version').isInt({min:1}),validate], asyncHandler(async(req,res)=>{
 const before=await Quotation.findOne({_id:req.params.id,deletedAt:null}); if(!before) throw fail('Quotation not found.',404);
 const quote=await Quotation.findOneAndUpdate({_id:before._id,deletedAt:null,version:Number(req.body.version),approvalRequired:true,approvedBy:{$exists:false},status:{$nin:['Rejected','Expired','Converted to Order']},validUntil:{$gte:new Date()}},{$set:{approvedBy:req.user.id},$inc:{version:1}},{new:true});
 if(!quote) throw fail('Discount request changed or no longer needs approval. Refresh before retrying.',409);await audit(req,'quotation',quote,'approve_discount',before.toObject());res.json(quote);
}));
router.get('/discount-master', admin, asyncHandler(async(req,res)=>{
  const page=Math.max(1,parseInt(req.query.page,10)||1),limit=25;
  const search=String(req.query.search||'').trim().slice(0,100);
  const expression=new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i');
  const filter={active:true,...(search?{$or:[{name:expression},{itemCode:expression},{make:expression},{model:expression}]}:{})};
  const [items,total,policy]=await Promise.all([Product.find(filter).select('name make model itemCode category standardDiscount updatedAt').sort({name:1,_id:1}).skip((page-1)*limit).limit(limit),Product.countDocuments(filter),currentSalesPolicy()]);
  res.json({items,total,page,limit,policy});
}));
router.put('/discount-master/:id', admin, id, [body('standardDiscount').custom(value=>value===null||typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100).withMessage('Enter a discount from 0 to 100, or use the default.'),body('updatedAt').isISO8601(),validate],asyncHandler(async(req,res)=>{
  const before=await Product.findOne({_id:req.params.id,active:true}).lean();if(!before)throw fail('Active product not found.',404);
  const record=await Product.findOneAndUpdate({_id:before._id,active:true,updatedAt:req.body.updatedAt},{$set:{standardDiscount:req.body.standardDiscount}},{new:true,runValidators:true});
  if(!record)throw fail('This product changed. Refresh before saving its discount.',409);
  await audit(req,'product',record,'update_discount_rule',before);res.json(record);
}));
router.get('/policy', asyncHandler(async (_req,res) => res.json(await currentSalesPolicy())));
router.put('/policy', admin, [body('standardDiscount').isFloat({min:0,max:100}), body('version').isInt({min:0}), validate], asyncHandler(async(req,res)=>{
 const policy=await currentSalesPolicy(); if(policy.version!==Number(req.body.version)) throw fail('Policy changed. Refresh before saving.',409);
 let saved; if(!policy.version) { try { saved=await SalesPolicy.create({_id:'company',standardDiscount:Number(req.body.standardDiscount),updatedBy:req.user.id}); } catch(error) { if(error.code===11000) throw fail('Policy changed. Refresh before saving.',409); throw error; } } else saved=await SalesPolicy.findOneAndUpdate({_id:'company',version:policy.version},{$set:{standardDiscount:Number(req.body.standardDiscount),updatedBy:req.user.id},$inc:{version:1}},{new:true,runValidators:true});
 if(!saved) throw fail('Policy changed. Refresh before saving.',409); await audit(req,'sales_policy',saved,'update'); res.json(saved);
}));
router.get('/customers', permit('view'), asyncHandler(async (_req, res) => res.json({ items: await SalesCustomer.find({ deletedAt: null }).select('-changeHistory').sort({ createdAt: -1 }) })));
const cv = [...customerValidators(), validate];
function customerData(req) {
  const fields = [...classificationFields, 'contacts', 'name', 'mobile', 'address', 'city', 'state', 'district', 'pinCode', 'ownerName', 'ownerMobile', 'managerSameAsOwner', 'managerName', 'managerMobile', 'source', 'location', 'competitorBrands'];
  if (req.salesUser.role === 'admin') fields.push('grade', 'creditDays', 'creditLimit', 'openingBalance', 'openingBalanceDate');
  return Object.fromEntries(fields.filter(k => req.body[k] !== undefined).map(k => [k, req.body[k]]));
}
router.post('/customers', cv, asyncHandler(async (req, res) => {
  const data = { ...customerData(req), ...await resolveClassification(req.body) };
  if ((req.salesUser.role === 'sales' || data.location) && !point(data.location)) throw fail('Capture the customer location or enter both valid latitude and longitude before adding this customer.');
  if (!await requireDuplicateReview(req, res, data)) return;
  const created = customerChange({}, data, req.salesUser);
  const record = await SalesCustomer.create({ ...data, createdBy: req.user.id, createdByName: req.salesUser.name, lastEditedBy: req.salesUser.name, lastEditedAt: created.at, changeHistory: [created] });
  await audit(req, 'customer', record, 'create'); res.status(201).json(record);
}));
router.patch('/customers/:id', permit('edit'), id, cv, asyncHandler(async (req, res) => {
  if ((await accessFor(req.user))['customer.edit'] !== 'edit') throw fail('You do not have permission to edit existing customers.', 403);
  const original = await SalesCustomer.findOne({ _id: req.params.id, deletedAt: null });
  if (!original) throw fail('Customer not found.', 404);
  const before = original.toObject();
  const values = { ...customerData(req), ...await resolveClassification(req.body, original) };
  if (!await requireDuplicateReview(req, res, { ...before, ...values }, original._id)) return;
  const history = customerChange(before, values, req.salesUser);
  const record = await SalesCustomer.findOneAndUpdate({ _id: req.params.id, deletedAt: null, version: req.body.version }, { $set: { ...values, lastEditedBy: req.salesUser.name, lastEditedAt: history.at }, $inc: { version: 1 }, $push: { changeHistory: history } }, { new: true, runValidators: true });
  if (!record) throw fail('Customer changed. Reload and review changes.', 409);
  await audit(req, 'customer', record, 'edit', before); res.json(record);
}));
router.post('/customers/:id/purchases', admin, id, [
  body('product').isMongoId(),
  body('purchaseDate').isISO8601(),
  body('quantity').isInt({ min: 1, max: 100000 }),
  body('serialNumber').optional({ values: 'falsy' }).isString().isLength({ max: 200 }),
  body('modelNumber').optional({ values: 'falsy' }).isString().isLength({ max: 200 }),
  body('manufacturingDate').optional({ values:'falsy' }).isISO8601(),
  body('installationDate').optional({ values:'falsy' }).isISO8601(),
  body('coverageStatus').optional().isIn(['Warranty','AMC','Out of Warranty']),
  body('warrantyEndDate').optional({ values: 'falsy' }).isISO8601(),
  validate
], asyncHandler(async (req, res) => {
  const [customer, product] = await Promise.all([
    SalesCustomer.findOne({ _id: req.params.id, deletedAt: null }),
    Product.findOne({ _id: req.body.product, active: true, itemType: { $ne: 'service' } })
  ]);
  if (!customer) throw fail('Customer not found.', 404);
  if (!product) throw fail('Choose an active catalogue product.');
  const before = customer.toObject();
  customer.purchaseHistory.push({
    product: product._id,
    productName: product.name,
    make: product.make,
    model: product.model,
    purchaseDate: new Date(req.body.purchaseDate),
    quantity: Number(req.body.quantity),
    serialNumber: req.body.serialNumber?.trim(),
    modelNumber: req.body.modelNumber?.trim(),
    manufacturingDate: req.body.manufacturingDate || undefined, installationDate: req.body.installationDate || undefined, coverageStatus: req.body.coverageStatus || 'Warranty',
    warrantyEndDate: req.body.warrantyEndDate ? new Date(req.body.warrantyEndDate) : undefined,
    warrantyExpiryDate: machineWarranty(req.body).warrantyExpiryDate,
    createdBy: req.user.id
  });
  await customer.save();
  await audit(req, 'customer_purchase', customer, 'map_purchase', before);
  res.status(201).json(purchaseWarrantyView(customer));
}));

export function purchaseWarrantyView(customer) {
  const output = customer.toObject();
  output.purchaseHistory = (output.purchaseHistory || []).map(purchase => ({ ...purchase, ...machineWarranty(purchase) }));
  return output;
}
router.patch('/customers/:id/purchases/:purchaseId', admin, id, [
  param('purchaseId').isMongoId(), body('purchaseDate').isISO8601({ strict: true }),
  body('installationDate').optional({ values: 'null' }).isISO8601({ strict: true }), validate
], asyncHandler(async (req, res) => {
  const customer = await SalesCustomer.findOne({ _id: req.params.id, deletedAt: null });
  const purchase = customer?.purchaseHistory.id(req.params.purchaseId);
  if (!purchase) throw fail('Purchase not found.', 404);
  const before = customer.toObject();
  purchase.purchaseDate = req.body.purchaseDate;
  purchase.installationDate = req.body.installationDate || null;
  purchase.warrantyExpiryDate = machineWarranty(purchase).warrantyExpiryDate;
  await customer.save();
  await audit(req, 'customer_purchase', customer, 'update_purchase_dates', before);
  res.json(purchaseWarrantyView(customer));
}));
router.get('/products', permit('view'), asyncHandler(async (req, res) => {
  const filter = { active: true }; if (req.query.search) filter.$text = { $search: String(req.query.search).slice(0, 100) };
  const items = await Product.find(filter).limit(100).sort({ name: 1 }).lean();
  res.json({ items: req.salesUser.role === 'admin' ? items : items.map(({ documents, diagram, preInstallationChecklist, packingList, ...item }) => item) });
}));
router.post('/products', admin, asyncHandler(async (req, res) => {
  const record = await Product.create({...productData(req.body),...await productClassification(req.body)});
  await audit(req, 'product', record, 'create'); res.status(201).json(record);
}));
router.patch('/products/:id', admin, id, asyncHandler(async (req, res) => {
  const before = await Product.findById(req.params.id).lean();
  if (!before) throw fail('Product not found.', 404);
  if (!req.body.updatedAt) throw fail('Reload the product before editing.', 409);
  const values = {...productData(req.body),...await productClassification(req.body,before)};
  if (values.itemType !== (before.itemType || 'product')) throw fail('Item type cannot be changed after creation. Create a separate item.', 409);
  const record = await Product.findOneAndUpdate({ _id: req.params.id, updatedAt: req.body.updatedAt }, { $set: values }, { new: true, runValidators: true });
  if (!record) throw fail('Product changed. Reload before editing stock or prices.', 409);
  await audit(req, 'product', record, 'edit', before); res.json(record);
}));
router.get('/quotations', permit('view'), requireAccess('sales.quotations'), asyncHandler(async (req, res) => {
  let filter = {};
  if (req.salesUser.role !== 'admin') { const admins = await User.find({ role: 'admin' }).distinct('_id'); filter = { $or: [{ salesperson: req.user.id }, { createdByRole: 'admin' }, { createdByRole: { $exists: false }, salesperson: { $in: admins } }] }; }
  const items = await Quotation.find({ ...filter, deletedAt: null }).sort({ createdAt: -1 }).limit(200);
  const machines = await Machine.find({ quotation: { $in: items.map(item => item._id) }, qrImage: { $exists: true }, qrDeletedAt: null }).select('quotation machineCode qrUrl qrImage status createdAt').lean();
  const byQuotation = new Map();
  for (const machine of machines) {
    const key = String(machine.quotation);
    if (!byQuotation.has(key)) byQuotation.set(key, []);
    byQuotation.get(key).push(machine);
  }
  res.json({ items: items.map(item => ({ ...item.toJSON(), qrCodes: byQuotation.get(String(item._id)) || [] })) });
}));
router.get('/customers/:id/products', permit('view'), id, asyncHandler(async (req, res) => {
  const customer = await SalesCustomer.findOne({ _id: req.params.id, deletedAt: null }).select('_id');
  if (!customer) throw fail('Customer not found.', 404);
  const items = await Machine.find({ salesCustomer: customer._id }).select('productType model serialNumber status createdAt').sort({ createdAt: -1 }).lean();
  res.json({ items });
}));
router.get('/customers/:id/qr-codes', permit('view'), id, asyncHandler(async (req, res) => {
  const customer = await SalesCustomer.findOne({ _id: req.params.id, deletedAt: null }).select('_id');
  if (!customer) throw fail('Customer not found.', 404);
  const machines = await Machine.find({ salesCustomer: customer._id, quotation: { $ne: null }, qrImage: { $exists: true }, qrDeletedAt: null }).select('machineCode productType model serialNumber qrUrl qrImage status quotation createdAt').sort({ createdAt: -1 }).lean();
  const quotations = await Quotation.find({ _id: { $in: machines.map(machine => machine.quotation).filter(Boolean) } }).select('number').lean();
  const quoteNumbers = new Map(quotations.map(quote => [String(quote._id), quote.number]));
  res.json({ items: machines.map(machine => ({ ...machine, quotationNumber: quoteNumbers.get(String(machine.quotation)) || '' })) });
}));
router.get('/qr-archive', permit('view'), asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const term = String(req.query.search || '').trim().slice(0, 100);
  const filter = { qrImage: { $exists: true }, qrDeletedAt: null, ...(req.salesUser.role === 'admin' ? {} : { salesperson: req.user.id }) };
  if (term) {
    const expression = searchRegex(term);
    const [quotes, crmRecords, registered] = await Promise.all([
      Quotation.find({ number: expression }).select('_id').lean(),
      SalesCustomer.find({ deletedAt: null }).select('name mobile'),
      Customer.find({ deletedAt: null, $or: [{ name: expression }, { mobile: expression }] }).select('_id').lean()
    ]);
    const crm = crmRecords.filter(customer => expression.test(customer.name || '') || expression.test(customer.mobile || ''));
    filter.$or = [
      { machineCode: expression },
      ...(quotes.length ? [{ quotation: { $in: quotes.map(item => item._id) } }] : []),
      ...(crm.length ? [{ salesCustomer: { $in: crm.map(item => item._id) } }] : []),
      ...(registered.length ? [{ registeredCustomer: { $in: registered.map(item => item._id) } }] : [])
    ];
  }
  const [total, machines] = await Promise.all([
    Machine.countDocuments(filter),
    Machine.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean()
  ]);
  const customerIds = [...machines.map(machine => machine.salesCustomer).filter(Boolean), ...machines.map(machine => machine.registeredCustomer).filter(Boolean)];
  const quoteIds = machines.map(machine => machine.quotation).filter(Boolean);
  const [crm, registered, quotations] = await Promise.all([
    SalesCustomer.find({ _id: { $in: customerIds } }).select('name mobile'),
    Customer.find({ _id: { $in: customerIds } }).select('name mobile').lean(),
    Quotation.find({ _id: { $in: quoteIds } }).select('number').lean()
  ]);
  const orders = await SalesOrder.find({ machines: { $in: machines.map(machine => machine._id) } })
    .select('number machines engineer installationStatus assignedAt')
    .populate('engineer', 'name mobile active')
    .lean();
  const assignedEngineers = await Engineer.find({ _id: { $in: machines.map(machine => machine.assignedEngineer).filter(Boolean) } })
    .select('name mobile active')
    .lean();
  const customerMap = new Map([...crm.map(item => item.toObject({ getters: true })), ...registered].map(item => [String(item._id), item]));
  const quoteMap = new Map(quotations.map(item => [String(item._id), item.number]));
  const engineerMap = new Map(assignedEngineers.map(engineer => [String(engineer._id), engineer]));
  const assignmentMap = new Map();
  for (const order of orders) {
    for (const machineId of order.machines) {
      assignmentMap.set(String(machineId), {
        orderId: String(order._id),
        orderNumber: order.number,
        status: order.installationStatus || 'Unassigned',
        assignedAt: order.assignedAt,
        engineer: order.engineer || null
      });
    }
  }
  const items = machines.map(machine => {
    const legacy = assignmentMap.get(String(machine._id)) || {};
    const machineAssigned = Boolean(machine.assignedEngineer);
    const machineStatus = machine.installationStatus && machine.installationStatus !== 'Unassigned'
      ? machine.installationStatus
      : legacy.status || 'Unassigned';
    return {
      ...machine,
      customer: customerMap.get(String(machine.salesCustomer || machine.registeredCustomer)) || null,
      quotationNumber: quoteMap.get(String(machine.quotation)) || '',
      assignment: {
        ...legacy,
        status: machineStatus,
        assignedAt: machine.assignedAt || legacy.assignedAt,
        engineer: machineAssigned ? engineerMap.get(String(machine.assignedEngineer)) || null : legacy.engineer || null
      }
    };
  });
  res.json({ items, page, limit, total, pages: Math.ceil(total / limit) });
}));
async function assignInstallationMachine(req, { machineId, orderId, archiveOnly = false }) {
  const [machine, engineer] = await Promise.all([
    Machine.findOne({ _id: machineId, ...(archiveOnly ? { qrImage: { $exists: true }, qrDeletedAt: null } : {}) }),
    Engineer.findOne({ _id: req.body.engineer, active: true }).select('name mobile')
  ]);
  if (!machine) throw fail(archiveOnly ? 'QR code not found in the archive.' : 'Machine not found.', 404);
  if (!engineer) throw fail('Choose an active engineer.');
  if (machine.status === 'installed' || machine.installationStatus === 'Installed') throw fail('Completed installations cannot be reassigned.', 409);
  const order = await SalesOrder.findOne({ machines: machine._id, ...(orderId ? { _id: orderId } : {}) }).populate('customer').populate('quotation', 'number');
  if (!order) throw fail('Machine is not linked to this installation order.', 404);
  const changedEngineer = String(machine.assignedEngineer || order.engineer || '') !== String(engineer._id);
  machine.assignedEngineer = engineer._id;
  machine.assignedBy = req.user.id;
  machine.assignedAt = new Date();
  machine.installationStatus = machine.installationStatus === 'In progress' ? 'In progress' : 'Assigned';
  await machine.save();
  if (changedEngineer) {
    const customerName = order.customer?.name || 'Customer';
    const address = order.customer?.address || '';
    const quotationNumber = order.quotation?.number || order.number;
    await EngineerNotification.create({
      engineer: engineer._id,
      order: order._id,
      title: 'Installation assigned',
      message: `${customerName}${address ? ` · ${address}` : ''} · ${quotationNumber} · QR: ${machine.machineCode}`,
      customerName,
      address,
      quotationNumber,
      qrNumbers: [machine.machineCode]
    });
  }
  await audit(req, 'machine', machine, 'assign_engineer');
  return { machine, engineer: { _id: engineer._id, name: engineer.name, mobile: engineer.mobile } };
}
router.post('/qr-archive/:id/assign', admin, id, [body('engineer').isMongoId(), validate], asyncHandler(async (req, res) => {
  res.json(await assignInstallationMachine(req, { machineId: req.params.id, archiveOnly: true }));
}));
router.post('/orders/:id/machines/:machineId/assign', admin, id, [param('machineId').isMongoId(), body('engineer').isMongoId(), validate], asyncHandler(async (req, res) => {
  res.json(await assignInstallationMachine(req, { machineId: req.params.machineId, orderId: req.params.id }));
}));
router.delete('/qr-archive/:id', admin, id, asyncHandler(async (req, res) => {
  const machine = await Machine.findOneAndUpdate(
    { _id: req.params.id, qrImage: { $exists: true }, qrDeletedAt: null },
    { $set: { qrDeletedAt: new Date() } },
    { new: true }
  ).select('_id machineCode');
  if (!machine) throw fail('QR code not found in the archive.', 404);
  res.json({ message: 'QR code removed from the archive.' });
}));
router.post('/quotations', requireAccess('sales.quotations', 'edit'), [body('clientId').isUUID(), body('customer').isMongoId(), body('customerType').optional().isIn(['crm', 'registered']), body('validUntil').isISO8601(), body('terms').isLength({ max: 4000 }), body('placeOfSupply').optional().isString().trim().isLength({max:120}), body('extendedWarranty').optional().custom(value => typeof value === 'boolean').withMessage('Extended warranty must be true or false.'), validate], asyncHandler(async (req, res) => {
  const existing = await Quotation.findOne({ salesperson: req.user.id, clientId: req.body.clientId }); if (existing) { if (existing.deletedAt) throw fail('This quotation was deleted. Start a new quotation.', 409); return res.json(existing); }
  const customerType = req.body.customerType || 'crm';
  const CustomerModel = customerType === 'registered' ? Customer : SalesCustomer;
  const customer = await CustomerModel.findOne({ _id: req.body.customer, deletedAt: null }); if (!customer) throw fail('Select an existing active customer.');
  if (new Date(req.body.validUntil) < new Date()) throw fail('Validity must be in the future.');
  if (!Array.isArray(req.body.items) || !req.body.items.length || req.body.items.length > 100) throw fail('Add 1–100 products.');
  const policy = await currentSalesPolicy();
  const lines = [];
  for (const item of req.body.items) {
    if (!mongoose.isValidObjectId(item.product)) throw fail('Invalid product.');
    const p = await Product.findOne({ _id: item.product, active: true });
    if (!p || (p.itemType !== 'service' && p.stock < item.quantity)) throw fail('Insufficient stock. Review the product master.');
    lines.push({ product: String(p._id), itemType: p.itemType || 'product', name: p.name, make: p.make, model: p.model, specifications: p.specifications, hsn:p.hsn, itemCode:p.itemCode, unit:p.unit, quantity: item.quantity, unitPrice: cataloguePrice(p, item.quantity), tax: p.tax, discount: item.discount, standardDiscount: p.standardDiscount ?? policy.standardDiscount, discountRuleUpdatedAt: p.updatedAt });
  }
  let totals; try { totals = calculate(lines); } catch (error) { throw fail(error.message); }
  const record = await Quotation.create({ extendedWarranty: req.body.extendedWarranty === true, placeOfSupply:placeOfSupply(customer,req.body.placeOfSupply).label, approvalRequired: requiresDiscountApproval(lines, policy.standardDiscount), standardDiscount: policy.standardDiscount, discountPolicyVersion: policy.version, createdByRole: req.salesUser.role, number: `VR1-${randomUUID().slice(0, 8).toUpperCase()}`, clientId: req.body.clientId, salesperson: req.user.id, salespersonSnapshot: { name: req.salesUser.name, email: req.salesUser.email }, customer: customer._id, customerType, customerModel: CustomerModel.modelName, customerSnapshot: customer.toObject(), items: totals.items, totals: { ...totals, items: undefined }, validUntil: req.body.validUntil, terms: req.body.terms });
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
    quote.approvalRequired = quote.approvalRequired || requiresDiscountApproval(quote.items, quote.standardDiscount || 0);
    const newlyApproved = approve && quote.approvalRequired && !quote.approvedBy;
    if (approve) { if (quote.approvalRequired) quote.approvedBy = quote.approvedBy || req.user.id; quote.status = 'Accepted'; }
    const CustomerModel = quote.customerType === 'registered' ? Customer : SalesCustomer;
    const c = await CustomerModel.findOne({ _id: quote.customer, deletedAt: null }).session(session);
    if (!c) throw fail('Customer is no longer active. Select an active customer before creating an order.');
    if (quote.approvalRequired && !quote.approvedBy) throw fail('Discount exceeds the standard limit and requires admin approval.', 403);
    const machines = [];
    for (const item of quote.items) {
      if (item.itemType === 'service') continue;
      const p = await Product.findOneAndUpdate({ _id: item.product, active: true, stock: { $gte: item.quantity } }, { $inc: { stock: -item.quantity } }, { new: true, session });
      if (!p) throw fail(`Insufficient stock for ${item.name}.`, 409);
      for (let i = 0; i < item.quantity; i++) {
        const machineCode = randomUUID().replaceAll('-', '').toUpperCase();
          const qrUrl = companyQrUrl();
          const qrImage = await QRCode.toDataURL(qrUrl, { width: 512, margin: 2, errorCorrectionLevel: 'H' });
          const [m] = await Machine.create([{ machineCode, qrUrl, qrImage, extendedWarranty: quote.extendedWarranty, product: p._id, purchaseDate: new Date(), manufacturingDate: p.manufacturingDate, productType: item.name, model: item.model, ...(quote.customerType === 'registered' ? { registeredCustomer: quote.customer } : { salesCustomer: quote.customer }), salesperson: quote.salesperson, quotation: quote._id }], { session }); machines.push(m._id);
      }
    }
    [order] = await SalesOrder.create([{ extendedWarranty: quote.extendedWarranty, number: `SO-${quote.number}`, quotation: quote._id, customer: quote.customer, customerType: quote.customerType || 'crm', customerModel: CustomerModel.modelName, salesperson: quote.salesperson, machines, status: machines.length ? 'Awaiting installation' : 'Service order created', total: quote.totals.total }], { session });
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
  const orderScope = scope(req);
  const [total, orders] = await Promise.all([
    SalesOrder.countDocuments(orderScope),
    SalesOrder.find(orderScope).sort({ createdAt: -1 }).limit(200)
  ]);
  const expected = new Map(orders.map(order => [order.id, order.machines.length]));
  await SalesOrder.populate(orders, [{ path: 'machines', select: 'machineCode productType model serialNumber status assignedEngineer installationStatus assignedAt extendedWarranty', populate: { path: 'assignedEngineer', select: 'name mobile active' } }, { path: 'customer' }, { path: 'quotation', select: 'number' }, { path: 'engineer', select: 'name mobile active' }]);
  const items = orders.map(order => ({ ...order.toJSON(), missingMachineCount: expected.get(order.id) - order.machines.length }));
  res.json({ items, total });
}));
router.post('/orders/:id/assign', admin, id, [body('engineer').isMongoId(), validate], asyncHandler(async (req, res) => {
  const [order, engineer] = await Promise.all([
    SalesOrder.findById(req.params.id).populate('customer').populate('quotation', 'number').populate('machines', 'machineCode'),
    Engineer.findOne({ _id: req.body.engineer, active: true }).select('name')
  ]);
  if (!order) throw fail('Order not found.', 404);
  if (!engineer) throw fail('Choose an active engineer.');
  if (order.installationStatus === 'Installed') throw fail('Completed installations cannot be reassigned.', 409);
  if (!order.machines.length) throw fail('This order has no machines to install.', 409);
  const changedEngineer = String(order.engineer || '') !== String(engineer._id);
  order.engineer = engineer._id;
  order.assignedBy = req.user.id;
  order.assignedAt = new Date();
  order.installationStatus = order.installationStatus === 'In progress' ? 'In progress' : 'Assigned';
  order.status = order.installationStatus === 'In progress' ? 'In progress' : 'Assigned';
  await order.save();
  if (changedEngineer) {
    const customerName = order.customer?.name || 'Customer';
    const address = order.customer?.address || '';
    const quotationNumber = order.quotation?.number || order.number;
    const qrNumbers = order.machines.map(machine => machine.machineCode);
    await EngineerNotification.create({
      engineer: engineer._id,
      order: order._id,
      title: 'Installation assigned',
      message: `${customerName}${address ? ` · ${address}` : ''} · ${quotationNumber} · QR: ${qrNumbers.join(', ')}`,
      customerName,
      address,
      quotationNumber,
      qrNumbers
    });
  }
  await audit(req, 'order', order, 'assign_engineer');
  res.json({ ...order.toJSON(), engineer: { _id: engineer._id, name: engineer.name } });
}));
router.get('/roles', admin, asyncHandler(async (_req, res) => res.json({ items: await SalesRole.find() })));
router.put('/roles/sales', admin, [body('permissions').isArray(), body('permissions.*').isIn(['view', 'create', 'edit', 'approve', 'export']), validate], asyncHandler(async (req, res) => {
  const role = await SalesRole.findOneAndUpdate({ name: 'sales' }, { permissions: req.body.permissions }, { upsert: true, new: true }); await audit(req, 'role', role, 'permissions'); res.json(role);
}));
router.get('/audit', admin, asyncHandler(async (req, res) => {
  const { actor, action, employee, includePermissions } = req.query;
  const filter = {};
  if (actor) {
    if (typeof actor !== 'string' || !mongoose.isValidObjectId(actor)) throw fail('Enter a valid audit user ID.');
    filter.actor = actor;
  }
  if (action) filter.action = String(action);
  const dates = auditDates(req.query);
  if (Object.keys(dates).length) filter.createdAt = dates;
  const [sales, permissions] = await Promise.all([
    employee ? [] : SalesAudit.find(filter).sort({ createdAt: -1 }).limit(100).populate('actor', 'name'),
    includePermissions === 'true' ? permissionAudit(req.query) : []
  ]);
  const items = [
    ...sales,
    ...permissions.map((item, index) => ({
      _id: item._id + ':' + index,
      createdAt: item.changes.at,
      actor: { _id: item.changes.actor, name: item.changes.actorName },
      entity: item.kind,
      entityId: item.target,
      action: item.changes.action,
      change: { feature: item.changes.feature, before: item.changes.before, after: item.changes.after }
    }))
  ].sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt)).slice(0, 100);
  res.set('Cache-Control', 'private, no-store').json({ items });
}));
export default router;
