import { registerCustomerBrands } from './competitor-brands.js';
import { requireDuplicateReview } from './customer-duplicates.js';
import categoryRouter, { CustomerCategory, resolveClassification, classificationFields } from './customer-categories.js';
import { point } from './customer-location.js';
import customerImport from './customer-import.js';
import { customerValidators } from './customer-validation.js';
import { deleteCustomer } from './customer-delete.js';
import { accessFor } from './access-control.js';
import { machineWarranty } from './machine-warranty.js';
import { Router } from 'express';
import { body, param, query } from 'express-validator';
import jwt from 'jsonwebtoken';
import { User, Engineer, Customer, Installation, Ticket } from './models.js';
import { SalesCustomer, Quotation, SalesOrder } from './sales-models.js';
import { CustomerVisit } from './customer-visit-model.js';
import { phoneKey } from './qr/scan-service.js';
import { config } from './config.js';
import { authenticate, asyncHandler, validate } from './middleware.js';
import { customerChange } from './customer-history.js';
import { reverseGeocode } from './customer-location.js';
import ExcelJS from 'exceljs';
const router = Router();
router.use('/field/customers/import', customerImport);
router.use('/field/categories', categoryRouter);
const fail = (message, status) => Object.assign(new Error(message), { status });
router.post('/auth/sales/login', [body('email').isEmail().normalizeEmail(), body('password').isLength({ min: 1, max: 128 }), validate], asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email, role: 'sales', deletedAt: null, active: { $ne: false } });
  if (!user || !await user.comparePassword(req.body.password)) throw fail('Email or password is incorrect.', 401);
  res.json({ token: jwt.sign({ id: user.id, role: 'sales', name: user.name }, config.jwtSecret, { expiresIn: '8h' }), user: { id: user.id, name: user.name, email: user.email, role: 'sales' } });
}));
router.use('/field', authenticate, asyncHandler(async (req, _res, next) => {
  if (req.user.role === 'engineer') {
    const engineer = await Engineer.findOne({ _id: req.user.id, active: true });
    if (!engineer) throw fail('Active engineer account required.', 403);
    req.fieldUser = { role: 'engineer', name: engineer.name, _id: engineer._id };
  } else {
    const user = await User.findById(req.user.id);
    if (!user || !['admin', 'sales', 'service'].includes(user.role)) throw fail('Field access required.', 403);
    req.fieldUser = user;
  } next();
}));
router.get('/field/session', (req, res) => res.json({ user: { id: String(req.fieldUser._id), role: req.fieldUser.role, name: req.fieldUser.name } }));
router.get('/field/history', asyncHandler(async (req, res) => {
  const { role, _id } = req.fieldUser;
  if (!['engineer', 'sales'].includes(role)) throw fail('Staff access required.', 403);
  const access = await accessFor({ role, id: String(_id) });
  const visits = await CustomerVisit.find({ employee: _id, employeeRole: role }).select('customerName punchInAt punchOutAt active').sort({ punchInAt: -1 }).lean();
  const items = visits.map(visit => ({ id: String(visit._id), type: 'Visit', date: visit.punchInAt, title: visit.customerName || 'Customer visit', status: visit.active ? 'In progress' : 'Completed', details: visit.punchOutAt ? `Departed ${new Date(visit.punchOutAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}` : 'Visit in progress' }));
  if (role === 'engineer') {
    const [installations, tickets] = await Promise.all([
      Installation.find({ engineer: _id }).select('customerName productType model serialNumber installationDate serviceReport.reportText serviceReport.engineerRemark').sort({ installationDate: -1 }).lean(),
      Ticket.find({ $or: [{ assignedEngineer: _id }, { 'serviceReport.submittedBy': _id }] }).select('ticketNumber issueCategory status description serviceReport.reportText serviceReport.submittedBy updatedAt createdAt').sort({ updatedAt: -1 }).lean()
    ]);
    items.push(...installations.map(record => ({ id: String(record._id), type: 'Installation', date: record.installationDate, title: record.productType || 'Installation', customer: record.customerName, status: 'Completed', details: [record.model, record.serialNumber && `Serial: ${record.serialNumber}`, record.serviceReport?.engineerRemark, record.serviceReport?.reportText].filter(Boolean).join(' · ') })));
    items.push(...tickets.map(ticket => ({ id: String(ticket._id), type: 'Service', date: ticket.updatedAt || ticket.createdAt, title: ticket.ticketNumber || 'Service ticket', customer: '', status: ticket.status, details: [ticket.issueCategory, ticket.description, String(ticket.serviceReport?.submittedBy || '') === String(_id) && ticket.serviceReport?.reportText].filter(Boolean).join(' · ') })));
  } else {
    const [quotations, orders, customers] = await Promise.all([
      access['sales.quotations'] === 'hidden' ? [] : Quotation.find({ salesperson: _id, deletedAt: null }).select('number status totals customerSnapshot createdAt').sort({ createdAt: -1 }),
      access['sales.quotations'] === 'hidden' ? [] : SalesOrder.find({ salesperson: _id }).select('number status total createdAt').sort({ createdAt: -1 }).lean(),
      SalesCustomer.find({ createdBy: _id, deletedAt: null }).select('name createdAt').sort({ createdAt: -1 })
    ]);
    items.push(...quotations.map(doc => { const record = doc.toJSON({ getters: true }); return { id: String(record._id), type: 'Quotation', date: record.createdAt, title: record.number || 'Quotation', customer: record.customerSnapshot?.name, status: record.status, details: record.totals?.total != null ? `Total: ₹${Number(record.totals.total).toLocaleString('en-IN')}` : '' }; }));
    items.push(...orders.map(order => ({ id: String(order._id), type: 'Order', date: order.createdAt, title: order.number || 'Order', status: order.status, details: order.total != null ? `Total: ₹${Number(order.total).toLocaleString('en-IN')}` : '' })));
    items.push(...customers.map(doc => { const record = doc.toJSON({ getters: true }); return { id: String(record._id), type: 'Customer', date: record.createdAt, title: record.name, status: 'Added' }; }));
  }
  items.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  res.set('Cache-Control', 'private, no-store').json({ items });
}));
router.get('/field/location/reverse', [query('latitude').isFloat({ min: -90, max: 90 }), query('longitude').isFloat({ min: -180, max: 180 }), validate], asyncHandler(async (req, res) => {
  if (!['admin', 'sales', 'engineer'].includes(req.fieldUser.role)) throw fail('Location lookup is available to admin, sales and engineers only.', 403);
  res.json(await reverseGeocode(req.query.latitude, req.query.longitude));
}));
router.get('/field/customers/export.xlsx', asyncHandler(async (_req, res) => {
  const [crm, registered] = await Promise.all([
    SalesCustomer.find({ deletedAt: null }).sort({ createdAt: -1 }),
    Customer.find({ deletedAt: null }).populate('machine', 'machineCode').sort({ createdAt: -1 }).lean()
  ]);
  const categoryNames = new Map((await CustomerCategory.find().lean()).map(c => [String(c._id), c.name]));
  const crmMobiles = new Set(crm.map(customer => phoneKey(customer.mobile)));
  const registeredUnique = registered.filter(customer => !crmMobiles.has(phoneKey(customer.mobile)));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'QR Machine Care';
  const customers = workbook.addWorksheet('Customers', { views: [{ state: 'frozen', ySplit: 1 }] });
  customers.columns = [
    { header: 'Customer type', key: 'type', width: 18 },
    { header: 'Name', key: 'name', width: 28 },
    { header: 'Mobile', key: 'mobile', width: 18 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Address', key: 'address', width: 42 },
    { header: 'City', key: 'city', width: 22 },
    { header: 'State', key: 'state', width: 22 },
    { header: 'District', key: 'district', width: 22 },
    { header: 'PIN code', key: 'pinCode', width: 14 },
    { header: 'Owner', key: 'owner', width: 22 },
    { header: 'Manager', key: 'manager', width: 22 },
    { header: 'Manager mobile', key: 'managerMobile', width: 18 },
    { header: 'Owner mobile', key: 'ownerMobile', width: 18 },
    { header: 'Source', key: 'source', width: 16 },
    { header: 'Grade', key: 'grade', width: 12 },
    { header: 'Credit days', key: 'creditDays', width: 14 },
    { header: 'Credit limit (INR)', key: 'creditLimit', width: 18 },
    { header: 'Competitor brands', key: 'competitorBrands', width: 30 },
    { header: 'Latitude', key: 'latitude', width: 14 },
    { header: 'Longitude', key: 'longitude', width: 14 },
    { header: 'Machine code', key: 'machine', width: 20 },
    { header: 'Product', key: 'product', width: 24 },
    { header: 'Model', key: 'model', width: 20 },
    { header: 'Serial number', key: 'serial', width: 24 },
    { header: 'Purchase date', key: 'purchaseDate', width: 20 },
    { header: 'Added', key: 'createdAt', width: 22 },
    { header: 'Contact Person', key: 'contactPerson', width: 24 }, { header: 'User Name', key: 'userName', width: 24 }, { header: 'User Contact No', key: 'userMobile', width: 20 }, { header: 'Opening Balance (INR)', key: 'openingBalance', width: 24 }, { header: 'Opening Balance Date', key: 'openingBalanceDate', width: 24 },
    { header: 'Category', key: 'category', width: 24 }, { header: 'Subcategory', key: 'subCategory', width: 24 }, { header: 'GSTIN', key: 'gstin', width: 22 }, { header: 'Shipping address', key: 'shippingAddress', width: 42 },
  ];
  for (const customer of crm) {
    customers.addRow({
      type: 'CRM', contactPerson: customer.contactPerson, userName: customer.userName, userMobile: customer.userMobile, openingBalance: customer.openingBalance || 0, openingBalanceDate: customer.openingBalanceDate, category: categoryNames.get(String(customer.category)), subCategory: categoryNames.get(String(customer.subCategory)), gstin: customer.gstin, shippingAddress: customer.shippingAddress, email: customer.email,
      name: customer.name,
      mobile: customer.mobile,
      address: customer.address,
      city: customer.city,
      state: customer.state,
      district: customer.district,
      pinCode: customer.pinCode,
      owner: customer.ownerName,
      ownerMobile: customer.ownerMobile,
      manager: customer.managerName,
      managerMobile: customer.managerMobile,
      source: customer.source,
      grade: customer.grade,
      creditDays: customer.creditDays,
      creditLimit: customer.creditLimit,
      competitorBrands: customer.competitorBrands,
      latitude: customer.location?.latitude,
      longitude: customer.location?.longitude,
      createdAt: customer.createdAt
    });
  }
  for (const customer of registeredUnique) {
    customers.addRow({
      type: 'Registered', grade: customer.grade, contactPerson: customer.contactPerson, userName: customer.userName, userMobile: customer.userMobile, openingBalance: customer.openingBalance || 0, openingBalanceDate: customer.openingBalanceDate, category: categoryNames.get(String(customer.category)), subCategory: categoryNames.get(String(customer.subCategory)), gstin: customer.gstin, shippingAddress: customer.shippingAddress,
      name: customer.name,
      mobile: customer.mobile,
      email: customer.email,
      address: customer.address,
      city: customer.city,
      state: customer.state,
      district: customer.district,
      pinCode: customer.pinCode,
      owner: customer.ownerName,
      ownerMobile: customer.ownerMobile,
      manager: customer.managerName,
      managerMobile: customer.managerMobile,
      latitude: customer.location?.latitude,
      longitude: customer.location?.longitude,
      machine: customer.machine?.machineCode,
      product: customer.productType,
      model: customer.model,
      serial: customer.serialNumber,
      purchaseDate: customer.purchaseDate,
      createdAt: customer.createdAt
    });
  }
  const purchases = workbook.addWorksheet('Purchase history', { views: [{ state: 'frozen', ySplit: 1 }] });
  purchases.columns = [
    { header: 'Customer', key: 'customer', width: 28 },
    { header: 'Mobile', key: 'mobile', width: 18 },
    { header: 'Product', key: 'product', width: 28 },
    { header: 'Make', key: 'make', width: 20 },
    { header: 'Model', key: 'model', width: 20 },
    { header: 'Purchase date', key: 'purchaseDate', width: 20 },
    { header: 'Quantity', key: 'quantity', width: 14 },
    { header: 'Serial number', key: 'serial', width: 24 },
    { header: 'Model number', key: 'modelNumber', width: 24 },
    { header: 'Warranty end', key: 'warranty', width: 20 }
  ];
  for (const customer of crm) {
    for (const purchase of customer.purchaseHistory || []) {
      purchases.addRow({
        customer: customer.name,
        mobile: customer.mobile,
        product: purchase.productName,
        make: purchase.make,
        model: purchase.model,
        purchaseDate: purchase.purchaseDate,
        quantity: purchase.quantity,
        serial: purchase.serialNumber,
        modelNumber: purchase.modelNumber,
        warranty: purchase.warrantyEndDate
      });
    }
  }
  for (const sheet of workbook.worksheets) {
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF145C4A' } };
  }
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="customers-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}));
router.post('/field/customers', [...customerValidators(), validate], asyncHandler(async (req, res) => {
  if (!['admin', 'sales', 'engineer'].includes(req.fieldUser.role)) throw fail('Customer creation is not permitted for this role.', 403);
  const fields = [...classificationFields, 'machinePhoto', 'competitorBrands', 'contacts', 'name', 'mobile', 'address', 'city', 'state', 'district', 'pinCode', 'ownerName', 'ownerMobile', 'managerSameAsOwner', 'managerName', 'managerMobile', 'source', 'location', ...(req.fieldUser.role === 'admin' ? ['grade', 'creditDays', 'creditLimit', 'openingBalance', 'openingBalanceDate'] : [])];
  const data = { ...Object.fromEntries(fields.filter(k => req.body[k] !== undefined).map(k => [k, req.body[k]])), ...await resolveClassification(req.body) };
  if ((req.fieldUser.role !== 'admin' || data.location) && !point(data.location)) throw fail('Capture GPS or enter both coordinates before adding the customer.', 422);
  if (!await requireDuplicateReview(req, res, data)) return;
  if (data.competitorBrands) await registerCustomerBrands(data.competitorBrands, req.user.id);
  const history = customerChange({}, data, req.fieldUser);
  const record = await SalesCustomer.create({ ...data, createdBy: req.fieldUser._id, createdByName: req.fieldUser.name, lastEditedBy: req.fieldUser.name, lastEditedAt: history.at, changeHistory: [history] });
  res.status(201).json({ ...record.toJSON(), recordType: 'crm' });
}));
router.get('/field/customers', asyncHandler(async (_req, res) => {
  const [crm, registered] = await Promise.all([SalesCustomer.find({ deletedAt: null }).select('-changeHistory').sort({ createdAt: -1 }), Customer.find({ deletedAt: null }).select('machinePhoto competitorBrands contacts category subCategory gstin shippingAddress contactPerson userName userMobile openingBalance openingBalanceDate grade name mobile email address city state district pinCode ownerName ownerMobile managerSameAsOwner managerName managerMobile location geoLocation locationSource geocodingStatus machine serialNumber model productType __v lastEditedBy lastEditedAt').sort({ createdAt: -1 })]);
  const crmMobiles = new Set(crm.map(customer => phoneKey(customer.mobile)));
  res.json({ items: [...crm.map(c => ({ ...c.toJSON(), recordType: 'crm' })), ...registered.filter(customer => !crmMobiles.has(phoneKey(customer.mobile))).map(c => ({ ...c.toJSON(), version: c.__v || 0, recordType: 'registered' }))] });
}));
const identity = [param('type').isIn(['crm', 'registered']), param('id').isMongoId(), validate];
router.get('/field/customers/:type/:id', identity, asyncHandler(async(req,res)=>{
 const crm=req.params.type==='crm';const record=await (crm?SalesCustomer:Customer).findOne({_id:req.params.id,deletedAt:null}).select('-changeHistory');
 if(!record) throw fail('Customer not found.',404);const output = record.toJSON();
 if (crm && req.fieldUser.role === 'admin') output.purchaseHistory = (output.purchaseHistory || []).map(purchase => ({ ...purchase, ...machineWarranty(purchase) }));
 if (crm && req.fieldUser.role !== 'admin') for (const purchase of output.purchaseHistory || []) { delete purchase.warrantyEndDate; delete purchase.warrantyExpiryDate; }
 res.json({...output,recordType:req.params.type,version:crm?record.version:record.__v||0});
}));
router.patch('/field/customers/:type/:id', identity, [...customerValidators({ edit: true }), validate], asyncHandler(async (req, res) => {
  if ((await accessFor({ ...req.user, role: req.fieldUser.role }))['customer.edit'] !== 'edit') throw fail('You do not have permission to edit existing customers.', 403);
  const crm = req.params.type === 'crm'; const Model = crm ? SalesCustomer : Customer;
  const record = await Model.findOne({ _id: req.params.id, deletedAt: null }); if (!record) throw fail('Customer not found.', 404);
  const values = Object.fromEntries([...classificationFields, 'machinePhoto', 'competitorBrands', 'contacts', 'name', 'mobile', 'address', 'city', 'state', 'district', 'pinCode', 'ownerName', 'ownerMobile', 'managerSameAsOwner', 'managerName', 'managerMobile', ...(req.fieldUser.role === 'admin' ? ['openingBalance', 'openingBalanceDate', 'grade'] : []), ...(crm ? ['location', ...(req.fieldUser.role === 'admin' ? ['grade', 'creditDays', 'creditLimit', 'openingBalance', 'openingBalanceDate'] : [])] : ['email', 'location'])].filter(k => req.body[k] !== undefined).map(k => [k, req.body[k]]));
  Object.assign(values, await resolveClassification(req.body, record));
  if (values.managerSameAsOwner ?? record.managerSameAsOwner) {
    values.managerName = values.ownerName ?? record.ownerName ?? '';
    values.managerMobile = values.ownerMobile ?? record.ownerMobile ?? '';
  }
  values.mobile = values.mobile.replace(/\D/g, '');
  if (values.location) values.location = Object.fromEntries(['latitude', 'longitude'].filter(k => values.location[k] !== undefined).map(k => [k, Number(values.location[k])]));
  if (!await requireDuplicateReview(req, res, { ...record.toObject(), ...values }, record._id)) return;
  if (values.competitorBrands) await registerCustomerBrands(values.competitorBrands, req.user.id);
  const history = customerChange(record.toObject(), values, req.fieldUser);
  const versionKey = crm ? 'version' : '__v';
  const result = await Model.findOneAndUpdate({ _id: record._id, deletedAt: null, [versionKey]: Number(req.body.version) }, { $set: { ...values, lastEditedBy: req.fieldUser.name, lastEditedAt: history.at }, $inc: { [versionKey]: 1 }, ...(Object.keys(history.changes).length ? { $push: { changeHistory: history } } : {}) }, { new: true, runValidators: true });
  if (!result) throw fail('Customer was edited by someone else. Refresh and review before saving.', 409);
  const output = result.toJSON(); delete output.changeHistory;
  res.json({ ...output, recordType: req.params.type, version: crm ? result.version : result.__v });
}));
router.delete('/field/customers/:type/:id', identity, body('version').isInt({ min: 0 }), validate, asyncHandler(async (req, res) => {
  if (req.fieldUser.role !== 'admin') throw fail('Only admins can delete customers.', 403);
  res.json(await deleteCustomer({ type: req.params.type, id: req.params.id, version: Number(req.body.version), actor: req.fieldUser }));
}));
router.get('/field/customers/:type/:id/history', identity, asyncHandler(async (req, res) => {
  if (req.fieldUser.role !== 'admin') throw fail('Admin access required.', 403);
  const record = await (req.params.type === 'crm' ? SalesCustomer : Customer).findById(req.params.id);
  if (!record) throw fail('Customer not found.', 404);
  res.json({ items: record.changeHistory.map(h => h.toJSON()).reverse() });
}));
router.get('/field/quotations', asyncHandler(async (req, res) => {
  if (!['admin', 'sales'].includes(req.fieldUser.role)) throw fail('Sales access required.', 403);
  const admins = await User.find({ role: 'admin' }).distinct('_id');
  res.json({ items: await Quotation.find({ deletedAt: null, $or: [{ createdByRole: 'admin' }, { createdByRole: { $exists: false }, salesperson: { $in: admins } }] }).sort({ createdAt: -1 }) });
}));
export default router;
