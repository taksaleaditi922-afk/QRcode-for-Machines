import { companyQrUrl } from '../company-routes.js';
import { accessFor } from '../access-control.js';
import { customerDetails } from './scan-service.js';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { QrCode } from './qr-model.js';
import { Customer } from '../models.js';
import { SalesCustomer } from '../sales-models.js';
import { config } from '../config.js';
import { parse, codeSchema, batchSchema, linkSchema, adminChangeSchema, reassignSchema } from './qr-validation.js';
const fail = (message, status = 422) => Object.assign(new Error(message), { status });
const key = data => `${data.customerType}:${data.customerId}`;
const location = gps => ({ type: 'Point', coordinates: [gps.longitude, gps.latitude], accuracy: gps.accuracy, capturedAt: new Date(gps.capturedAt) });
const url = () => companyQrUrl();
const event = (req, action, fields = {}) => ({ action, actorId: req.qrUser.id, actorRole: req.qrUser.role, actorName: req.qrUser.name, at: new Date(), ...fields });
const hash = (action, data) => createHash('sha256').update(JSON.stringify({ action, data })).digest('hex');
async function customer(data) {
  const found = await (data.customerType === 'crm' ? SalesCustomer : Customer).findOne({ _id: data.customerId, deletedAt: null });
  if (!found) throw fail('Customer not found or deleted.', 404);
  return found;
}
async function existing(code) { const record = await QrCode.findOne({ code: parse(codeSchema, code) }); if (!record) throw fail('QR code not found.', 404); return record; }
function replay(record, req, data, action) {
  const previous = record.audit.find(e => e.requestId === data.requestId);
  if (!previous) return false;
  if (String(previous.actorId) !== req.qrUser.id || previous.requestHash !== hash(action, data)) throw fail('This request ID was already used for a different action.', 409);
  return true;
}
function result(record) { return { code: record.code, status: record.status, customerId: record.customerId, customerType: record.customerType, assignedBy: record.assignedBy, assignedAt: record.assignedAt, installationLocation: record.installationLocation, version: record.version }; }
export async function generate(req, res) {
  const { quantity } = parse(batchSchema, req.body); const batchId = randomUUID();
  const records = await QrCode.insertMany(Array.from({ length: quantity }, () => ({ code: `QR-${randomBytes(12).toString('hex').toUpperCase()}`, batchId, audit: [event(req, 'generated')] })));
  res.status(201).json({ batchId, items: records.map(r => ({ ...result(r), url: url(r.code) })) });
}
export async function list(req, res) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1); const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const filter = {}; if (req.query.status) { if (!['unassigned', 'assigned', 'deactivated'].includes(req.query.status)) throw fail('Invalid status.'); filter.status = req.query.status; }
  const [items, total] = await Promise.all([QrCode.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), QrCode.countDocuments(filter)]);
  res.json({ items: items.map(r => ({ ...r, url: url(r.code) })), total, page, limit });
}
export async function lookup(req, res) {
  const r = await existing(req.params.code);
  res.json({ ...result(r), ...(req.qrUser.role === 'admin' ? { audit: r.audit, url: url(r.code) } : {}) });
}
export async function current(req, res) {
  const data = parse(linkSchema.pick({ customerType: true, customerId: true }), req.query); await customer(data);
  const record = await QrCode.findOne({ customerKey: key(data), status: 'assigned' }); res.json({ qr: record ? result(record) : null });
}
export async function image(req, res) {
  const r = await existing(req.params.code); res.type('png').send(await QRCode.toBuffer(url(r.code), { width: 320, margin: 2 }));
}
export async function link(req, res) {
  const code = parse(codeSchema, req.params.code); const data = parse(linkSchema, req.body); let record = await existing(code);
  if (replay(record, req, data, 'linked')) return res.json({ ...result(record), replayed: true });
  await customer(data);
  if (record.status !== 'unassigned') throw fail('This QR code is already assigned or deactivated.', 409);
  const already = await QrCode.exists({ customerKey: key(data), status: 'assigned' }); if (already) throw fail('Customer already has an assigned QR code.', 409);
  try {
    record = await QrCode.findOneAndUpdate({ code, status: 'unassigned', version: record.version }, { $set: { status: 'assigned', customerId: data.customerId, customerType: data.customerType, customerKey: key(data), assignedBy: req.qrUser.id, assignedRole: req.qrUser.role, assignedAt: new Date(), installationLocation: location(data.gps) }, $inc: { version: 1 }, $push: { audit: event(req, 'linked', { toCustomer: key(data), requestId: data.requestId, requestHash: hash('linked', data) }) } }, { new: true, runValidators: true });
  } catch(e) { if (e.code === 11000) throw fail('Customer already has an assigned QR code.', 409); throw e; }
  if (!record) { const latest = await existing(code); if (replay(latest, req, data, 'linked')) return res.json({ ...result(latest), replayed: true }); throw fail('QR code changed. Refresh before linking.', 409); }
  await (data.customerType === 'crm' ? SalesCustomer : Customer).findOneAndUpdate({ _id: data.customerId, deletedAt: null }, { $set: { location: { latitude: data.gps.latitude, longitude: data.gps.longitude } } }, { runValidators: true });
  res.json(result(record));
}
export async function change(req, res) {
  const action = req.params.action; if (!['unlink', 'reassign', 'deactivate'].includes(action)) throw fail('Unknown QR action.', 404);
  const data = parse(action === 'reassign' ? reassignSchema : adminChangeSchema, req.body);
  const record = await existing(req.params.code); const actionName = { unlink: 'unlinked', reassign: 'reassigned', deactivate: 'deactivated' }[action];
  if (replay(record, req, data, actionName)) return res.json({ ...result(record), replayed: true });
  if (action !== 'deactivate' && record.status !== 'assigned' || record.status === 'deactivated') throw fail('This action is not allowed for the current QR status.', 409);
  if (action === 'reassign') { await customer(data); if (record.customerKey === key(data)) throw fail('This QR already belongs to the selected customer.'); }
  const values = action === 'reassign' ? { status: 'assigned', customerId: data.customerId, customerType: data.customerType, customerKey: key(data), assignedBy: req.qrUser.id, assignedRole: req.qrUser.role, assignedAt: new Date(), installationLocation: location(data.gps) }
    : action === 'unlink' ? { status: 'unassigned', customerId: null, customerType: null, customerKey: null, assignedBy: null, assignedRole: null, assignedAt: null }
    : { status: 'deactivated' };
  let updated;
  try { updated = await QrCode.findOneAndUpdate({ _id: record._id, version: data.version, status: record.status }, { $set: values, ...(action === 'unlink' ? { $unset: { installationLocation: '' } } : {}), $inc: { version: 1 }, $push: { audit: event(req, actionName, { fromCustomer: record.customerKey, toCustomer: action === 'reassign' ? key(data) : null, reason: data.reason, requestId: data.requestId, requestHash: hash(actionName, data) }) } }, { new: true, runValidators: true }); }
  catch(e) { if (e.code === 11000) throw fail('The destination customer already has a QR code.', 409); throw e; }
  if (!updated) { const latest = await existing(record.code); if (replay(latest, req, data, actionName)) return res.json({ ...result(latest), replayed: true }); throw fail('QR code changed. Refresh before trying again.', 409); }
  res.json(result(updated));
}

export async function scan(req, res) {
  const record = await existing(req.params.code);
  res.set('Cache-Control', 'private, no-store');
  if (record.status !== 'assigned') return res.json({ code: record.code, status: record.status, canLink: req.qrUser.role === 'engineer' && record.status === 'unassigned' });
  const access = await accessFor(req.qrUser);
  const details = await customerDetails(record.customerType, record.customerId, true, access['finance.revenue'] !== 'hidden' || req.qrUser.role === 'service');
  res.json({ ...result(record), role: req.qrUser.role, ...details });
}