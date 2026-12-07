import { machineWarranty } from './machine-warranty.js';
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { Customer, Machine } from './models.js';
import { Product, SalesCustomer, SalesAudit } from './sales-models.js';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { matchesPhone } from './customer-identity.js';
import { companyQrUrl } from './company-routes.js';
const router = Router();
const fail = message => Object.assign(new Error(message), { status: 422 });
export function machineValues(input) {
  if (!mongoose.isValidObjectId(input.product)) throw fail('Select a catalogue product.');
  if (!String(input.serialNumber || '').trim() || String(input.serialNumber).length > 200) throw fail('Enter a serial number (up to 200 characters).');
  if (String(input.modelNumber || '').length > 200) throw fail('Model number is too long.');
  const data = { product: input.product, serialNumber: String(input.serialNumber).trim(), modelNumber: String(input.modelNumber || '').trim(), coverageStatus: input.coverageStatus || 'Warranty' };
  if (Object.hasOwn(input, 'invoiceNumber')) { if (typeof input.invoiceNumber !== 'string' || input.invoiceNumber.trim().length > 100) throw fail('Enter an invoice number up to 100 characters.'); data.invoiceNumber = input.invoiceNumber.trim(); }
  if (!['Warranty', 'AMC', 'Out of Warranty'].includes(data.coverageStatus)) throw fail('Choose Warranty, AMC or Out of Warranty.');
  for (const key of ['purchaseDate', 'manufacturingDate', 'installationDate', ...(Object.hasOwn(input, 'invoiceDate') ? ['invoiceDate'] : [])]) {
    if (!input[key]) { data[key] = null; continue; }
    const date = String(input[key]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw fail(`Enter a valid ${key}.`);
    data[key] = new Date(date);
  }
  if (data.manufacturingDate && data.purchaseDate && data.manufacturingDate > data.purchaseDate) throw fail('MFD cannot be after the purchase date.');
  return data;
}
async function customerFor(type, id) {
  if (!['crm', 'registered'].includes(type) || !mongoose.isValidObjectId(id)) throw fail('Choose a customer.');
  const customer = await (type === 'crm' ? SalesCustomer : Customer).findOne({ _id: id, deletedAt: null });
  if (!customer) throw fail('Customer not found.');
  return customer;
}
const relation = (type, customer) => type === 'crm' ? { salesCustomer: customer._id } : { $or: [{ registeredCustomer: customer._id }, { _id: customer.machine }] };
router.use(['/customers/:type/:id/machines', '/machine-lookup', '/machine-import'], authenticate, allowRoles('admin', 'sales', 'engineer'));
router.get('/machine-lookup', asyncHandler(async(req,res)=>{
 const search=String(req.query.search||'').trim(); if(search.length<3) return res.json({items:[]});
 const [crm,registered]=await Promise.all([SalesCustomer.find({deletedAt:null}),Customer.find({deletedAt:null})]);
 const identities=[...crm.map(record=>({type:'crm',record})),...registered.map(record=>({type:'registered',record}))];
 const matched=identities.filter(item=>matchesPhone(item.record,search)||String(item.record.name).toLowerCase().includes(search.toLowerCase()));
 const ids=matched.map(item=>item.record._id); const code=search.toUpperCase();
 const machines=await Machine.find({$or:[{serialNumber:search},{machineCode:code},{salesCustomer:{$in:ids}},{registeredCustomer:{$in:ids}},{_id:{$in:matched.map(item=>item.record.machine).filter(Boolean)}}]}).limit(50).select('machineCode productType model serialNumber status salesCustomer registeredCustomer');
 res.set('Cache-Control','private, no-store').json({items:machines.map(machine=>{const owner=identities.find(item=>String(item.record._id)===String(machine.salesCustomer||machine.registeredCustomer)||String(item.record.machine)===machine.id);return {...machine.toObject(),customerName:owner?.record.name,address:owner?.record.address};})});
}));
router.get('/customers/:type/:id/machines', asyncHandler(async (req, res) => {
  const customer = await customerFor(req.params.type, req.params.id);
  res.json({ items: (await Machine.find(relation(req.params.type, customer)).select('product productType serialNumber model modelNumber purchaseDate manufacturingDate installationDate invoiceNumber invoiceDate coverageStatus status machineCode').sort({ createdAt: -1 }).lean()).map(item => ({ ...item, ...(req.user.role === 'admin' ? machineWarranty(item) : {}) })), products: await Product.find({ active: true, itemType: { $ne: 'service' } }).select('name model itemCode').sort({ name: 1 }) });
}));
async function saveMachine({ type, customer, input, actor, id }) {
  const data = machineValues(input);
  const product = await Product.findOne({ _id: data.product, active: true, itemType: { $ne: 'service' } });
  if (!product) throw fail('Choose an active machine product.');
  if (await Machine.exists({ serialNumber: data.serialNumber, ...(id ? { _id: { $ne: id } } : {}) })) throw fail('This serial number already belongs to a machine. Edit the existing machine instead.');
  const before = id ? await Machine.findOne({ _id: id, ...relation(type, customer) }) : null;
  if (id && !before) throw fail('Machine is not linked to this customer.');
  const values = { ...data, productType: product.name, model: data.modelNumber || product.model, ...(type === 'crm' ? { salesCustomer: customer._id } : { registeredCustomer: customer._id }) };
  // Imported history may record an installed machine without fabricating an engineer report.
  const machine = before ? Object.assign(before, values) : new Machine({ ...values, machineCode: randomUUID().replaceAll('-', '').toUpperCase(), qrUrl: companyQrUrl(), status: data.installationDate ? 'installed' : 'generated' });
  await machine.save();
  await SalesAudit.create({ entity: 'machine', entityId: machine.id, actor, action: before ? 'update_customer_mapping' : 'map_customer_machine', after: machine.toObject() });
  return machine;
}
router.post('/customers/:type/:id/machines', allowRoles('admin'), asyncHandler(async (req, res) => res.status(201).json(await saveMachine({ type: req.params.type, customer: await customerFor(req.params.type, req.params.id), input: req.body, actor: req.user.id }))));
router.patch('/customers/:type/:id/machines/:machineId', allowRoles('admin'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.machineId)) throw fail('Invalid machine.');
  res.json(await saveMachine({ type: req.params.type, customer: await customerFor(req.params.type, req.params.id), input: req.body, actor: req.user.id, id: req.params.machineId }));
}));
const columns = ['customerPhone', 'productCode', 'serialNumber', 'modelNumber', 'purchaseDate', 'manufacturingDate', 'installationDate', 'coverageStatus'];
const invoiceColumns = ['invoiceNumber', 'invoiceDate'];
router.get('/machine-import/template', allowRoles('admin'), (_req, res) => res.type('text/csv').attachment('machine-mapping-template.csv').send('\uFEFF' + [...columns, ...invoiceColumns].join(',') + '\r\n'));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('file');
router.post('/machine-import', allowRoles('admin'), upload, asyncHandler(async (req, res) => {
  if (!req.file) throw fail('Upload a CSV or XLSX file.');
  const workbook = new ExcelJS.Workbook(); let sheet;
  try {
  if (/\.xlsx$/i.test(req.file.originalname)) { await workbook.xlsx.load(req.file.buffer); sheet = workbook.worksheets[0]; }
  else if (/\.csv$/i.test(req.file.originalname)) sheet = await workbook.csv.read(Readable.from([req.file.buffer]));
  else throw fail('Use a CSV or XLSX file.');
  } catch(error) { throw fail(error.status ? error.message : 'This file could not be read. Use the CSV/XLSX template.'); }
  if (!sheet || sheet.rowCount > 501) throw fail('Import up to 500 rows.');
  const headers = sheet.getRow(1).values.slice(1).map(value => String(value || '').replace(/^\uFEFF/, '').trim());
  if (columns.some(column => !headers.includes(column)) || headers.some(column => ![...columns, ...invoiceColumns].includes(column)) || new Set(headers).size !== headers.length) throw fail('Use the machine mapping template headers.');
  const [crm, registered, products] = await Promise.all([SalesCustomer.find({ deletedAt: null }), Customer.find({ deletedAt: null }), Product.find({ active: true, itemType: { $ne: 'service' } })]);
  const registeredMachines=await Machine.find({_id:{$in:registered.map(customer=>customer.machine).filter(Boolean)}}).select('salesCustomer').lean();
  const identities = [...crm.map(customer=>({ type:'crm', customer })), ...registered.filter(customer=>!registeredMachines.find(machine=>String(machine._id)===String(customer.machine))?.salesCustomer).map(customer=>({ type:'registered', customer }))];
  const seen = new Set((await Machine.find().select('serialNumber').lean()).map(machine=>machine.serialNumber).filter(Boolean));
  const valid = [], issues = [];
  for (let row = 2; row <= sheet.rowCount; row++) {
    if (sheet.getRow(row).cellCount > headers.length) {issues.push({row,message:'Extra columns found. Use the template headers.'});continue;}
    const input = {}; let unsupported=false; headers.forEach((key, index) => { const value=sheet.getRow(row).getCell(index+1).value; if(value && typeof value==='object' && !(value instanceof Date)) unsupported=true; input[key] = value instanceof Date ? value.toISOString().slice(0,10) : String(value ?? '').trim(); });
    if(unsupported){issues.push({row,message:'Use plain values or dates, not formulas or linked cells.'});continue;}
    if (Object.values(input).every(value=>!value)) continue;
    try {
      const matches = identities.filter(item=>matchesPhone(item.customer,input.customerPhone));
      if (matches.length !== 1) throw fail(matches.length ? 'Phone matches multiple customers. Resolve the duplicate records before mapping.' : 'No customer matches this phone. Import the customer first.');
      const catalog = products.filter(product=>String(product.itemCode || product._id) === input.productCode);
      if (catalog.length !== 1) throw fail('Product code must match one active catalogue item code or product ID.');
      const data = machineValues({ ...input, product: catalog[0].id });
      if (seen.has(data.serialNumber)) throw fail('Serial number already exists in the database or file.');
      seen.add(data.serialNumber); valid.push({ row, ...matches[0], input: { ...input, product: catalog[0].id }, productName: catalog[0].name });
    } catch(error) { issues.push({ row, message: error.message }); }
  }
  if (req.query.commit !== 'true') return res.json({ validCount: valid.length, issues, preview: valid.map(item=>({ row:item.row, customer:item.customer.name, product:item.productName, serialNumber:item.input.serialNumber })) });
  const imported = [];
  for (const item of valid) { try { imported.push(await saveMachine({ ...item, actor:req.user.id })); } catch(error) { issues.push({ row:item.row, message:error.message }); } }
  res.json({ importedCount: imported.length, issues });
}));
export default router;
