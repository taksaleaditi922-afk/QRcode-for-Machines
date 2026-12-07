import { accessFor } from './access-control.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { User, Engineer, Customer, Ticket, Installation } from './models.js';
import { SalesCustomer, SalesOrder } from './sales-models.js';
import { FinanceAccount } from './finance-models.js';
import { authenticate, asyncHandler } from './middleware.js';
import { financeError as fail, paise, validDate, todayIST, financeSummary, advanceBalance, receiptMime } from './finance-domain.js';
const router = Router();
const receiptDir = process.env.FINANCE_RECEIPT_DIR || fileURLToPath(new URL('../private-receipts/', import.meta.url));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
const oid = () => new mongoose.Types.ObjectId();
function text(value, label, required = true, max = 1000) {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.trim().length > max || required && !value.trim()) throw fail(`${label} is required (maximum ${max} characters).`);
  return value.trim();
}
function validId(id) { if (!mongoose.isValidObjectId(id)) throw fail('Invalid record identifier.'); return id; }
router.use(authenticate, asyncHandler(async (req, _res, next) => {
  const person = req.user.role === 'engineer' ? await Engineer.findOne({ _id: req.user.id, active: true }) : await User.findById(req.user.id);
  const role = req.user.role === 'engineer' ? 'engineer' : person?.role;
  if (!person || !['admin', 'engineer', 'sales'].includes(role)) throw fail('Finance access is not available for this account.', 403);
  req.actor = { id: person.id, name: person.name, role };
  const access = await accessFor(req.actor);
  req.showRevenue = access['finance.revenue'] !== 'hidden';
  req.claimAccess = access['finance.claims'];
  next();
}));
const admin = (req, _res, next) => req.actor.role === 'admin' ? next() : next(fail('Admin access required.', 403));
const claimant = (req, _res, next) => {
  if (!['engineer', 'sales'].includes(req.actor.role)) return next(fail('Expense claims must be submitted from an engineer or salesperson account.', 403));
  if (req.claimAccess !== 'edit') return next(fail('Expense claim submission is disabled for your account.', 403));
  next();
};
async function staffList() {
  const [engineers, sales] = await Promise.all([Engineer.find({ deletedAt: null }).select('name active'), User.find({ role: 'sales', deletedAt: null, active: { $ne: false } }).select('name')]);
  return [...engineers.map(e => ({ key: `engineer:${e.id}`, name: e.name, role: 'engineer', active: e.active })), ...sales.map(u => ({ key: `sales:${u.id}`, name: u.name, role: 'sales', active: true }))];
}
async function target(req) {
  const key = req.body?.staff || req.query.staff;
  if (req.actor.role !== 'admin') {
    const own = `${req.actor.role}:${req.actor.id}`;
    if (key && key !== own) throw fail('You can only access your own finance records.', 403);
    return { staffType: req.actor.role, person: req.actor.id, name: req.actor.name };
  }
  const [staffType, person, extra] = String(key || '').split(':');
  if (!['engineer', 'sales'].includes(staffType) || !mongoose.isValidObjectId(person) || extra) throw fail('Select an engineer or salesperson.');
  const found = staffType === 'engineer' ? await Engineer.findById(person) : await User.findOne({ _id: person, role: 'sales' });
  if (!found) throw fail('Staff member not found.', 404);
  return { staffType, person, name: found.name };
}
const empty = t => ({ ...t, version: 0, claims: [], advances: [], receipts: [], revenues: [], events: [] });
const keyFilter = t => ({ staffType: t.staffType, person: t.person });
async function mutate(req, action, apply, requestId = req.body?.requestId) {
  if (!/^[a-f0-9-]{36}$/i.test(requestId || '')) throw fail('A requestId is required. Refresh and retry.');
  const t = await target(req); const hash = createHash('sha256').update(JSON.stringify({ action, path: req.path, body: req.body })).digest('hex');
  let doc = await FinanceAccount.findOne(keyFilter(t));
  if (!doc) { try { doc = await FinanceAccount.create(t); } catch (e) { if (e.code !== 11000) throw e; doc = await FinanceAccount.findOne(keyFilter(t)); } }
  for (let attempt = 0; attempt < 6; attempt++) {
    const account = doc.toObject(); const previous = account.events.find(e => e.requestId === requestId);
    if (previous) { if (previous.requestHash !== hash) throw fail('This requestId was already used for a different change.', 409); return account; }
    const result = await apply(account);
    account.events.push({ action, entityId: String(result.id || ''), detail: result.detail, actorId: req.actor.id, actorName: req.actor.name, requestId, requestHash: hash, at: new Date() });
    const updated = await FinanceAccount.findOneAndUpdate({ _id: doc._id, version: doc.version }, { $set: { name: t.name, claims: account.claims, advances: account.advances, revenues: account.revenues, receipts: account.receipts, events: account.events }, $inc: { version: 1 } }, { new: true, runValidators: true });
    if (updated) return updated.toObject();
    doc = await FinanceAccount.findOne(keyFilter(t));
  }
  throw fail('These records changed concurrently. Refresh and retry.', 409);
}
function view(account, req) {
  const output = { ...account, canSubmitClaims: req.claimAccess === 'edit', receipts: account.receipts.map(({ filename, ...r }) => r), advances: account.advances.map(a => advanceBalance(account, a)), summary: financeSummary(account) };
  if (req.claimAccess === 'hidden') {
    delete output.claims;
    delete output.receipts;
    output.events = (output.events || []).filter(event => !/^(claim|receipt)\./.test(event.action));
  }
  if (!req.showRevenue) {
    delete output.revenues;
    output.events = (output.events || []).filter(event => !event.action.startsWith('revenue.'));
    redactRevenue(output.summary);
  }
  return output;
}
function redactRevenue(summary) {
  for (const key of ['billedRevenue', 'collectedRevenue', 'contribution']) delete summary[key];
}
async function links(req) {
  const customerType = req.body.customerType;
  if (!['crm', 'registered'].includes(customerType)) throw fail('Select a linked customer.');
  const customer = await (customerType === 'crm' ? SalesCustomer : Customer).findOne({ _id: validId(req.body.customer), deletedAt: null });
  if (!customer) throw fail('Customer not found.');
  const output = { customerType, customer: customer._id, customerName: customer.name };
  if (req.body.job) {
    const models = { ticket: Ticket, installation: Installation, order: SalesOrder }; const Model = models[req.body.jobType];
    if (!Model) throw fail('Invalid job type.');
    const job = await Model.findById(validId(req.body.job)); if (!job) throw fail('Job not found.');
    if (req.actor.role !== 'admin') {
      const assigned = req.actor.role === 'engineer' ? String(job.assignedEngineer || job.engineer) === req.actor.id : String(job.salesperson) === req.actor.id;
      if (!assigned) throw fail('This job is not assigned to you.', 403);
    }
    if (req.body.jobType === 'order' && (customerType !== 'crm' || String(job.customer) !== customer.id) || req.body.jobType === 'ticket' && (customerType !== 'registered' || String(job.customer) !== customer.id) || req.body.jobType === 'installation' && (customerType !== 'registered' || String(job.machine) !== String(customer.machine))) throw fail('The selected job does not belong to this customer.');
    Object.assign(output, { job: job._id, jobType: req.body.jobType, jobLabel: job.ticketNumber || job.number || `Installation ${job.id.slice(-6)}` });
  }
  return output;
}
router.get('/options', asyncHandler(async (req, res) => {
  const [crm, registered, staff] = await Promise.all([SalesCustomer.find({ deletedAt: null }).select('name'), Customer.find({ deletedAt: null }).select('name machine'), req.actor.role === 'admin' ? staffList() : []]);
  const engineer = req.actor.role === 'engineer'; const all = req.actor.role === 'admin';
  const [tickets, installs, orders] = await Promise.all([
    all || engineer ? Ticket.find(all ? {} : { assignedEngineer: req.actor.id }).select('ticketNumber customer').limit(1000) : [],
    all || engineer ? Installation.find(all ? {} : { engineer: req.actor.id }).select('machine customerName').limit(1000) : [],
    all || !engineer ? SalesOrder.find(all ? {} : { salesperson: req.actor.id }).select('number customer').limit(1000) : []
  ]);
  res.json({
    staff,
    customers: [...crm.map(c => ({ id: c.id, type: 'crm', name: c.name })), ...registered.map(c => ({ id: c.id, type: 'registered', name: c.name }))],
    jobs: [
      ...tickets.map(t => ({ id: t.id, type: 'ticket', label: t.ticketNumber, customerKey: 'registered:' + t.customer })),
      ...installs.map(i => ({ id: i.id, type: 'installation', label: 'Installation · ' + i.customerName, customerKey: 'registered:' + (registered.find(c => String(c.machine) === String(i.machine))?.id || '') })),
      ...orders.map(o => ({ id: o.id, type: 'order', label: o.number, customerKey: 'crm:' + o.customer }))
    ]
  });
}));
router.get('/pending-claims', admin, asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const [result] = await FinanceAccount.aggregate([
    { $unwind: '$claims' },
    { $match: { 'claims.status': 'Pending' } },
    { $sort: { 'claims.submittedAt': -1, 'claims._id': -1 } },
    { $facet: {
      items: [
        { $skip: (page - 1) * limit }, { $limit: limit },
        { $project: { _id: 0, claimId: '$claims._id', name: '$name', role: '$staffType', person: '$person', amount: '$claims.amount', category: '$claims.category', purpose: '$claims.purpose', customerName: '$claims.customerName', submittedAt: '$claims.submittedAt', receiptCount: { $size: '$claims.receipts' } } }
      ],
      totals: [{ $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$claims.amount' } } }]
    } }
  ]);
  res.set('Cache-Control', 'private, no-store');
  res.json({ items: (result?.items || []).map(item => ({ ...item, staff: `${item.role}:${item.person}` })), total: result?.totals[0]?.count || 0, amount: result?.totals[0]?.amount || 0, page, limit });
}));
router.get('/account', asyncHandler(async (req, res) => { const t = await target(req); const doc = await FinanceAccount.findOne(keyFilter(t)); res.json(view(doc?.toObject() || empty(t), req)); }));
router.get('/summary', asyncHandler(async (req, res) => {
  const from = validDate(req.query.from || todayIST().slice(0, 7) + '-01'); const to = validDate(req.query.to || todayIST()); if (from > to) throw fail('From date must be before To date.');
  let accounts;
  if (req.actor.role === 'admin') {
    const [docs, staff] = await Promise.all([FinanceAccount.find(), staffList()]);
    const existing = docs.map(d => d.toObject());
    accounts = [...existing, ...staff.filter(s => !existing.some(a => `${a.staffType}:${a.person}` === s.key)).map(s => empty({ staffType: s.role, person: s.key.split(':')[1], name: s.name }))];
  } else { const t = await target(req); const doc = await FinanceAccount.findOne(keyFilter(t)); accounts = [doc?.toObject() || empty(t)]; }
  const rows = accounts.map(a => financeSummary(a, from, to));
  const totals = rows.reduce((total, row) => { for (const field of ['claimed', 'pending', 'approvedExpenses', 'billedRevenue', 'collectedRevenue', 'contribution', 'outstandingAdvance', 'overdueCount']) total[field] = (total[field] || 0) + row[field]; return total; }, { claimed: 0, pending: 0, approvedExpenses: 0, billedRevenue: 0, collectedRevenue: 0, contribution: 0, outstandingAdvance: 0, overdueCount: 0 });
  if (!req.showRevenue) { rows.forEach(redactRevenue); redactRevenue(totals); }
  res.json({ from, to, rows, totals });
}));
router.post('/receipts', claimant, upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw fail('Choose a ticket or bill (JPEG, PNG, WebP or PDF).');
  const mime = receiptMime(req.file.buffer); if (!mime) throw fail('The file content must be a JPEG, PNG, WebP image or PDF.');
  const receipt = { _id: oid(), contentHash: createHash('sha256').update(req.file.buffer).digest('hex'), filename: randomUUID() + ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' }[mime]), originalName: req.file.originalname.replace(/[\r\n"\\/]/g, '_').slice(0, 150), mime, size: req.file.size, uploadedAt: new Date() };
  await mkdir(receiptDir, { recursive: true }); await writeFile(join(receiptDir, receipt.filename), req.file.buffer, { flag: 'wx' });
  try { await mutate(req, 'receipt.upload', account => { if (account.receipts.some(r => r.contentHash === receipt.contentHash)) throw fail('This bill has already been uploaded to this staff account. Use its existing upload.'); account.receipts.push(receipt); return { id: receipt._id, detail: 'Ticket/bill uploaded' }; }, String(receipt._id).padEnd(36, '0')); } catch(e) { await unlink(join(receiptDir, receipt.filename)); throw e; }
  res.status(201).json({ id: receipt._id, originalName: receipt.originalName, mime });
}));
router.get('/receipts/:id', asyncHandler(async (req, res) => {
  if (req.claimAccess === 'hidden') throw fail('Expense receipts are hidden for this account.', 403);
  const t = await target(req); const account = await FinanceAccount.findOne(keyFilter(t)); const receipt = account?.receipts.id(validId(req.params.id)); if (!receipt) throw fail('Receipt not found.', 404);
  res.set('Cache-Control', 'private, no-store'); res.type(receipt.mime); res.set('Content-Disposition', `inline; filename="${receipt.filename}"`); res.sendFile(join(receiptDir, receipt.filename));
}));
router.post('/claims', claimant, asyncHandler(async (req, res) => {
  const amount = paise(req.body.amount); const date = validDate(req.body.date); if (date > todayIST()) throw fail('Expense date cannot be in the future.');
  if (!['Travel', 'Lodging', 'Boarding', 'Other'].includes(req.body.category)) throw fail('Choose an expense category.');
  const linked = await links(req); const purpose = text(req.body.purpose, 'Purpose'); const from = text(req.body.from, 'From', req.body.category === 'Travel', 200); const to = text(req.body.to, 'To', req.body.category === 'Travel', 200);
  const ids = req.body.receipts; if (!Array.isArray(ids) || ids.length < 1 || ids.length > 10 || new Set(ids).size !== ids.length) throw fail('Attach 1–10 distinct tickets or bills.');
  const account = await mutate(req, 'claim.submit', a => {
    if (!ids.every(id => a.receipts.some(r => String(r._id) === String(id)))) throw fail('A receipt does not belong to this staff account.', 403);
    if (a.claims.some(c => c.receipts.some(id => ids.includes(String(id))))) throw fail('This receipt is already attached to another claim.');
    const advance = req.body.advance ? a.advances.find(v => String(v._id) === req.body.advance) : null; if (req.body.advance && !advance) throw fail('Advance not found.');
    if (advance && date < advance.date) throw fail('Expense date cannot precede its advance.');
    const claim = { _id: oid(), ...linked, date, amount, category: req.body.category, from, to, purpose, advance: advance?._id, receipts: ids, status: 'Pending', approvedAmount: 0, submittedAt: new Date() };
    a.claims.push(claim); return { id: claim._id, detail: `${claim.category} claim submitted` };
  }); res.status(201).json(view(account, req));
}));
router.post('/claims/:id/review', admin, asyncHandler(async (req, res) => {
  if (!['Approved', 'Rejected'].includes(req.body.status)) throw fail('Choose Approve or Reject.');
  const note = text(req.body.note, 'Review note', req.body.status === 'Rejected');
  const account = await mutate(req, 'claim.review', a => {
    const claim = a.claims.find(c => String(c._id) === req.params.id); if (!claim) throw fail('Claim not found.', 404); if (claim.status !== 'Pending') throw fail('This claim has already been reviewed.', 409);
    const amount = req.body.status === 'Approved' ? paise(req.body.approvedAmount) : 0; if (amount > claim.amount) throw fail('Approved amount cannot exceed claimed amount.');
    if (amount < claim.amount && !note) throw fail('Explain a partial approval or rejection.');
    Object.assign(claim, { status: req.body.status, approvedAmount: amount, reviewNote: note, reviewedBy: req.actor.name, reviewedAt: new Date() }); return { id: claim._id, detail: `Claim ${claim.status.toLowerCase()}` };
  }); res.json(view(account, req));
}));
router.post('/advances', admin, asyncHandler(async (req, res) => {
  const amount = paise(req.body.amount); const date = validDate(req.body.date); const dueDate = validDate(req.body.dueDate, 'Settlement due date'); if (dueDate < date || date > todayIST()) throw fail('Check issue date and settlement due date.');
  const destination = text(req.body.destination, 'Destination', true, 200); const purpose = text(req.body.purpose, 'Purpose');
  const account = await mutate(req, 'advance.issue', a => { const advance = { _id: oid(), amount, date, dueDate, destination, purpose, issuedBy: req.actor.name, returns: [] }; a.advances.push(advance); return { id: advance._id, detail: `Advance issued for ${destination}` }; }); res.status(201).json(view(account, req));
}));
router.post('/advances/:id/return', admin, asyncHandler(async (req, res) => {
  const amount = paise(req.body.amount); const date = validDate(req.body.date); const reference = text(req.body.reference, 'Return receipt/reference', true, 150);
  const account = await mutate(req, 'advance.return', a => { const advance = a.advances.find(v => String(v._id) === req.params.id); if (!advance) throw fail('Advance not found.', 404); if (date < advance.date || date > todayIST()) throw fail('Check the return date.'); if (amount > advanceBalance(a, advance).outstanding) throw fail('Return exceeds the outstanding advance balance.'); advance.returns.push({ amount, date, reference, recordedBy: req.actor.name }); return { id: advance._id, detail: 'Unspent advance returned' }; }); res.json(view(account, req));
}));
router.post('/advances/:id/remind', admin, asyncHandler(async (req, res) => {
  const account = await mutate(req, 'advance.remind', a => { const advance = a.advances.find(v => String(v._id) === req.params.id); if (!advance) throw fail('Advance not found.', 404); if (!advanceBalance(a, advance).outstanding) throw fail('This advance has no outstanding balance.'); advance.lastRemindedAt = new Date(); return { id: advance._id, detail: 'In-app settlement reminder sent' }; }); res.json(view(account, req));
}));
router.post('/revenues', admin, asyncHandler(async (req, res) => {
  const amount = paise(req.body.amount); const date = validDate(req.body.date); if (date > todayIST()) throw fail('Revenue date cannot be in the future.'); const linked = await links(req); const reference = text(req.body.reference, 'Unique invoice reference', true, 150).toUpperCase(); const description = text(req.body.description, 'Description');
  if (!['Billed', 'Collected'].includes(req.body.status)) throw fail('Choose Billed or Collected.');
  const collectedDate = req.body.status === 'Collected' ? validDate(req.body.collectedDate || date) : undefined; if (collectedDate && (collectedDate < date || collectedDate > todayIST())) throw fail('Check collection date.');
  const account = await mutate(req, 'revenue.record', a => { if (a.revenues.some(r => r.reference === reference)) throw fail('This invoice reference is already recorded.', 409); const revenue = { _id: oid(), ...linked, amount, date, reference, description, status: req.body.status, collectedDate, recordedBy: req.actor.name }; a.revenues.push(revenue); return { id: revenue._id, detail: `Revenue recorded: ${reference}` }; }); res.status(201).json(view(account, req));
}));
router.post('/revenues/:id/collect', admin, asyncHandler(async (req, res) => {
  const date = validDate(req.body.date); const account = await mutate(req, 'revenue.collect', a => { const r = a.revenues.find(r => String(r._id) === req.params.id); if (!r) throw fail('Revenue record not found.', 404); if (r.status === 'Collected') throw fail('Revenue is already collected.', 409); if (date < r.date || date > todayIST()) throw fail('Check collection date.'); r.status = 'Collected'; r.collectedDate = date; return { id: r._id, detail: `Invoice collected: ${r.reference}` }; }); res.json(view(account, req));
}));
export default router;
