import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { reverseGeocode } from './customer-location.js';
import { body, param, query } from 'express-validator';
import mongoose from 'mongoose';
import { companyQrUrl } from './company-routes.js';
import { Engineer, Machine } from './models.js';
import { allowRoles, asyncHandler, authenticate, validate } from './middleware.js';

const schema = new mongoose.Schema({
  requestId: { type: String, required: true, unique: true },
  submissionKey: { type: String, unique: true, sparse: true },
  customerName: { type: String, required: true },
  mobile: { type: String, required: true },
  address: { type: String, required: true },
  location: { latitude: Number, longitude: Number },
  productType: String,
  lines: { type: [new mongoose.Schema({ productType: String, model: String, serialNumber: String, quantity: Number }, { _id: false })], default: undefined },
  model: String,
  serialNumber: String,
  invoiceNumber: String
}, { timestamps: true });
export const InstallationRequest = mongoose.model('InstallationRequest', schema);
export const installationRequestReference = id => 'IR-' + String(id).toUpperCase();

const duplicateWindowMs = 5 * 60 * 1000;
const requestFields = ['customerName', 'mobile', 'address', 'invoiceNumber'];

const requestLines = record => record.lines?.length ? record.lines : [{ productType: record.productType, model: record.model, serialNumber: record.serialNumber, quantity: 1 }];

function requestFingerprint(record) {
  const values = requestFields.map(field => String(record[field] ?? '').trim().replace(/\s+/g, ' ').toLowerCase());
  const lines = requestLines(record).map(line => JSON.stringify([
    ...['productType', 'model', 'serialNumber'].map(field => String(line[field] ?? '').trim().replace(/\s+/g, ' ').toLowerCase()),
    line.quantity
  ])).sort();
  return createHash('sha256').update(JSON.stringify([values, lines])).digest('hex');
}

function queueItems(records, machines) {
  const byId = new Map();
  for (const machine of machines) {
    const id = String(machine.installationRequest);
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(machine);
  }
  const recent = new Map();
  const groups = [];
  for (const record of records) {
    const key = requestFingerprint(record);
    const time = new Date(record.createdAt).getTime();
    const units = byId.get(String(record._id)) || [];
    const item = { ...record, reference: installationRequestReference(record._id), lines: requestLines(record), units };
    const group = recent.get(key);
    if (!group || group.time - time >= duplicateWindowMs || (group.item.units.length && units.length)) {
      const next = { time, item };
      recent.set(key, next);
      groups.push(next);
    } else if (units.length || !group.item.units.length) {
      group.item = item;
    }
  }
  return groups.map(group => group.item);
}
const router = Router();
const admin = [authenticate, allowRoles('admin')];
const optionalText = (field, max) => body(field).optional().isString().bail().trim().isLength({ max });
const submitLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

router.get('/installation-requests/location', submitLimit, [
  query('latitude').isFloat({ min: -90, max: 90 }),
  query('longitude').isFloat({ min: -180, max: 180 }),
  validate
], asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store').json(await reverseGeocode(req.query.latitude, req.query.longitude));
}));
router.post('/installation-requests', submitLimit, [
  body('requestId').isUUID(),
  body('customerName').isString().bail().trim().isLength({ min: 2, max: 160 }),
  body('mobile').isString().bail().trim().matches(/^\+?[0-9][0-9 -]{8,18}[0-9]$/).custom(value => /^\d{10,15}$/.test(value.replace(/\D/g, ''))),
  body('address').isString().bail().trim().isLength({ min: 5, max: 1000 }),
  body('location').optional().isObject(),
  body('location.latitude').if(body('location').exists()).isFloat({ min: -90, max: 90 }).toFloat(),
  body('location.longitude').if(body('location').exists()).isFloat({ min: -180, max: 180 }).toFloat(),
  body('productType').if(body('lines').not().exists()).isString().bail().trim().isLength({ min: 2, max: 180 }),
  body('lines').optional().isArray({ min: 1, max: 10 }).bail().custom(lines => {
    if (lines.some(line => !line || typeof line !== 'object' || !Number.isInteger(line.quantity) || line.quantity < 1 || (line.quantity > 1 && line.serialNumber))) throw new Error('Enter a whole quantity for each machine. Enter a serial number only for an individual unit.');
    if (lines.reduce((total, line) => total + line.quantity, 0) > 25) throw new Error('Enter up to 25 machines per request.');
    return true;
  }),
  body('lines.*.productType').isString().bail().trim().isLength({ min: 2, max: 180 }),
  optionalText('lines.*.model', 120), optionalText('lines.*.serialNumber', 120),
  optionalText('model', 120), optionalText('serialNumber', 120), optionalText('invoiceNumber', 100),
  validate
], asyncHandler(async (req, res) => {
  const { requestId, customerName, mobile, address, invoiceNumber, location } = req.body;
  const values = { customerName, mobile: mobile.replace(/\D/g, ''), address, invoiceNumber, lines: requestLines(req.body).map(({ productType, model, serialNumber, quantity }) => ({ productType, model, serialNumber, quantity })) };
  const fingerprint = requestFingerprint(values);
  const now = Date.now();
  const bucket = Math.floor(now / duplicateWindowMs);
  const submissionKey = fingerprint + ':' + bucket;
  const recent = await InstallationRequest.find({ mobile: values.mobile, createdAt: { $gt: new Date(now - duplicateWindowMs) } }).sort({ createdAt: 1 }).lean();
  let record = await InstallationRequest.findOne({ requestId }) || recent.find(item => requestFingerprint(item) === fingerprint);
  if (!record) {
    try {
      record = await InstallationRequest.create({ ...values, location, requestId, submissionKey });
    } catch (error) {
      if (error.code !== 11000) throw error;
      record = await InstallationRequest.findOne({ $or: [{ requestId }, { submissionKey }] });
      if (!record) throw error;
    }
  }
  res.status(201).json({ reference: installationRequestReference(record._id) });
}));

router.get('/admin/installation-requests', ...admin, [query('page').optional().isInt({ min: 1, max: 10000 }), validate], asyncHandler(async (req, res) => {
  const page = Number(req.query.page || 1);
  const records = await InstallationRequest.find().select('-requestId -submissionKey').sort({ createdAt: -1, _id: -1 }).lean();
  const machines = await Machine.find({ installationRequest: { $in: records.map(record => record._id) } })
    .select('installationRequest machineCode status installationStatus assignedEngineer').populate('assignedEngineer', 'name').lean();
  const items = queueItems(records, machines);
  res.set('Cache-Control', 'private, no-store').json({
    total: items.length,
    items: items.slice((page - 1) * 25, page * 25)
  });
}));

router.post('/admin/installation-requests/:id/assign', ...admin, [
  param('id').isMongoId(), body('engineerId').isMongoId(), validate
], asyncHandler(async (req, res) => {
  const [record, engineer] = await Promise.all([
    InstallationRequest.findById(req.params.id),
    Engineer.findOne({ _id: req.body.engineerId, active: true, deletedAt: null }).select('name')
  ]);
  if (!record) return res.status(404).json({ message: 'Installation request not found.' });
  if (!engineer) return res.status(422).json({ message: 'Select an active engineer.' });
  const units = requestLines(record).flatMap(line => Array.from({ length: line.quantity }, () => line));
  for (const [index, unit] of units.entries()) {
    // Stable IDs let an interrupted assignment resume without duplicating units.
    const id = index === 0 ? record._id : createHash('sha256').update(String(record._id) + ':' + index).digest('hex').slice(0, 24);
    try {
      await Machine.create({
        _id: id,
        installationRequest: record._id,
        machineCode: randomBytes(8).toString('hex').toUpperCase(),
        qrUrl: companyQrUrl(),
        productType: unit.productType,
        model: unit.model,
        serialNumber: unit.serialNumber,
        invoiceNumber: record.invoiceNumber,
        assignedEngineer: engineer._id,
        assignedBy: req.user.id,
        assignedAt: new Date(),
        installationStatus: 'Assigned'
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      const machine = await Machine.findOne({ _id: id, installationRequest: record._id }).select('assignedEngineer').lean();
      if (!machine) throw error;
      if (String(machine.assignedEngineer) !== String(engineer._id)) return res.status(409).json({ message: 'Another engineer has already been assigned to this request.' });
    }
  }
  res.json({ assignedCount: units.length });
}));

export default router;
