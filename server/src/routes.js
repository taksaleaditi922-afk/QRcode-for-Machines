import { installationFilter, selectedFilter, exportReportWorkbook } from './report-exports.js';
import { outcomeForCall, serviceReportTemplate } from './service-report-template.js';
import { InstallationRequest } from './installation-requests.js';
import { Product } from './sales-models.js';
import { commissioningCertificate } from './commissioning-certificate.js';
import { addCommissioningSheet } from './commissioning-excel.js';
import { visibleResources, installationProof, ticketVideoUpload, storeTicketVideo, verifyTicketVideo, sendTicketVideo } from './product-resources.js';
import { accessFor, requireAccess } from './access-control.js';
import { installationBalance } from './installation-balance.js';
import { machineWarranty } from './machine-warranty.js';
import { uploadDirectory } from './storage.js';
import { companyQrUrl, companyIdentities } from './company-routes.js';
import { matchesPhone, matchesPhoneHash } from './customer-identity.js';
import { SalesCustomer, SalesOrder, Quotation } from './sales-models.js';
import { AttendanceProfile } from './attendance-models.js';
import { serviceTicketSession, serviceProductSnapshot, ticketProductText, attachTicketCustomers } from './ticket-products.js';
import { QrCode } from './qr/qr-model.js';
import { verifiedMachineSession, phoneHash, phoneKey, customerDetails, customerPhoneHashValid } from './qr/scan-service.js';
import { deleteCustomer } from './customer-delete.js';
import { Router } from 'express';
import { body, param, query } from 'express-validator';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import ExcelJS from 'exceljs';
import archiver from 'archiver';
import PDFDocument from 'pdfkit';
import multer from 'multer';
import { mkdirSync } from 'node:fs';
import { readFile, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { Machine, Installation, Customer, Ticket, Engineer, EngineerAttendanceRecord, User, EngineerNotification } from './models.js';
import { config } from './config.js';
import { allowRoles, asyncHandler, authenticate, pageQuery, validate } from './middleware.js';
import { createOtpChallenge, notifyBackOffice, notifyEngineerAssignment, sendCustomerConfirmation, verifyOtpChallenge } from './services.js';

const router = Router();
const publicLink = () => companyQrUrl();
const tokenFor = (payload, expiresIn = '8h') => jwt.sign(payload, config.jwtSecret, { expiresIn });
const cleanCode = () => randomBytes(8).toString('hex').toUpperCase();
const searchRegex = (value) => new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const engineerMobileVariants = (value) => {
  const digits = String(value).replace(/\D/g, '');
  const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return national === digits ? [national, ...(national.length === 10 ? [`91${national}`] : [])] : [national, digits];
};
async function relatedSearchIds(expression) {
  const [machines, customers] = await Promise.all([
    Machine.distinct('_id', { machineCode: expression }),
    Customer.distinct('_id', { $or: [{ name: expression }, { mobile: expression }] })
  ]);
  return { machines, customers };
}
const formatIST = (value) => value ? new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
}).format(new Date(value)) : '';
const isValidDateKey = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
const istDateKey = (date) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).format(date);
function dashboardDateKeys(from, to) {
  const first = new Date(`${from}T00:00:00+05:30`);
  const last = new Date(`${to}T00:00:00+05:30`);
  const bucket = (last.getTime() - first.getTime()) / (24 * 60 * 60 * 1000) > 62 ? 'month' : 'day';
  const keys = [];
  if (bucket === 'month') {
    const [year, month] = from.split('-').map(Number);
    const [lastYear, lastMonth] = to.split('-').map(Number);
    const cursor = new Date(Date.UTC(year, month - 1, 1));
    const end = new Date(Date.UTC(lastYear, lastMonth, 1));
    while (cursor < end) {
      keys.push(cursor.toISOString().slice(0, 7));
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  } else {
    for (let cursor = first; cursor <= last; cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)) {
      keys.push(istDateKey(cursor));
    }
  }
  return { bucket, keys, start: first, end: new Date(last.getTime() + 24 * 60 * 60 * 1000) };
}
const checklistDefaults = ['Machine mounted securely', 'Electrical connections checked', 'Safety guards verified', 'Test run completed'];
const uploadDir = uploadDirectory;
mkdirSync(uploadDir, { recursive: true });
const imageExtensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const imageUpload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, callback) => callback(null, `${randomBytes(16).toString('hex')}${imageExtensions[file.mimetype] || '.img'}`)
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => callback(null, Boolean(imageExtensions[file.mimetype]))
});
const invoiceUpload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, _file, callback) => callback(null, `${randomBytes(16).toString('hex')}.pdf`)
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => callback(null, file.mimetype === 'application/pdf')
});

function allowImageUpload(req, res, next) {
  authenticate(req, res, () => {
    if (!['admin', 'service', 'sales', 'engineer', 'company-customer', 'machine-customer', 'qr-customer'].includes(req.user.role)) return res.status(403).json({ message: 'You do not have permission to upload photos.' });
    if (req.user.role === 'qr-customer') return serviceTicketSession(req.user).then(() => next()).catch(next);
    if (req.user.role === 'company-customer') return serviceTicketSession(req.user).then(session => {if(!session.customer) throw Object.assign(new Error('Link a customer before uploading a service photo.'),{status:403});next();}).catch(next);
    if (req.user.role === 'machine-customer') return verifiedMachineSession(req.user).then(() => next()).catch(next);
    next();
  });
}
router.post('/uploads', allowImageUpload, imageUpload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(422).json({ message: 'Choose a JPEG, PNG, or WebP image to upload.' });
  const content = await readFile(req.file.path);
  const validImage = req.file.mimetype === 'image/jpeg'
    ? content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff
    : req.file.mimetype === 'image/png'
      ? content.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      : content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP';
  if (!validImage) {
    await unlink(req.file.path);
    return res.status(422).json({ message: 'The uploaded file is not a valid JPEG, PNG, or WebP image.' });
  }
  res.status(201).json({ filename: req.file.filename, url: `/uploads/${req.file.filename}` });
}));

router.post('/uploads/invoice', authenticate, allowRoles('admin', 'service', 'engineer'), invoiceUpload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(422).json({ message: 'Choose a PDF invoice copy to upload.' });
  const content = await readFile(req.file.path);
  if (!content.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    await unlink(req.file.path);
    return res.status(422).json({ message: 'The uploaded file is not a valid PDF.' });
  }
  res.status(201).json({ filename: req.file.filename, url: `/uploads/${req.file.filename}` });
}));

router.post('/auth/login', [body('email').isEmail().normalizeEmail(), body('password').isLength({ min: 1 }), validate], asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email, deletedAt: null, active: { $ne: false } });
  if (!user || !(await user.comparePassword(req.body.password))) return res.status(401).json({ message: 'Email or password is incorrect.' });
  if (user.role === 'sales') return res.status(403).json({ message: 'Use the salesperson login to access the Sales app.' });
  res.json({ token: tokenFor({ id: user.id, role: user.role, name: user.name }), user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

router.post('/auth/engineer/login', [
  body('mobile').matches(/^\+?[0-9\s-]{10,16}$/),
  body('password').isLength({ min: 1, max: 128 }),
  validate
], asyncHandler(async (req, res) => {
  const engineer = await Engineer.findOne({ mobile: { $in: engineerMobileVariants(req.body.mobile) }, active: true });
  if (!engineer?.passwordHash || !(await bcrypt.compare(req.body.password, engineer.passwordHash))) {
    return res.status(401).json({ message: 'Mobile number or password is incorrect.' });
  }
  res.json({ token: tokenFor({ id: engineer.id, role: 'engineer', name: engineer.name }), user: { id: engineer.id, name: engineer.name, role: 'engineer' } });
}));

router.post('/auth/customer/otp', [body('mobile').matches(/^\+?[0-9\s-]{10,16}$/), validate], asyncHandler(async (req, res) => {
  const mobile = req.body.mobile.replace(/\D/g, '');
  const result = await createOtpChallenge(mobile, 'customer-registration');
  res.json({ message: 'Verification code sent.', ...result });
}));
router.post('/auth/customer/verify', [body('mobile').matches(/^\+?[0-9\s-]{10,16}$/), body('otp').isLength({ min: 6, max: 6 }), validate], asyncHandler(async (req, res) => {
  const mobile = req.body.mobile.replace(/\D/g, '');
  if (!(await verifyOtpChallenge(mobile, 'customer-registration', req.body.otp))) return res.status(401).json({ message: 'The verification code is invalid or expired.' });
  res.json({ verificationToken: tokenFor({ mobile, role: 'verified-customer' }, '20m') });
}));

router.post('/auth/customer/access/otp', (_req, res) => res.status(410).json({ message: 'Use /api/scan/otp with the QR or machine code.' }));
router.post('/auth/customer/access/verify', (_req, res) => res.status(410).json({ message: 'Use /api/scan/verify to verify the QR owner.' }));
router.get('/machines/lookup/:machineCode', authenticate, [param('machineCode').isAlphanumeric(), validate], asyncHandler(async (req, res) => {
  const machine = await Machine.findOne({ machineCode: req.params.machineCode.toUpperCase() }).select('machineCode status productType model serialNumber salesCustomer registeredCustomer invoiceNumber invoiceDate installationDate coverageStatus product purchaseDate extendedWarranty').lean();
  if (!machine) return res.status(404).json({ message: 'Machine not found.' });
  if (['machine-customer', 'machine-enrollment'].includes(req.user.role)) {
    const verified = await verifiedMachineSession(req.user, req.user.role === 'machine-enrollment');
    if (String(verified.machine._id) !== String(machine._id)) return res.status(403).json({ message: 'This session cannot access another machine.' });
  } else if (!['admin','service','sales','engineer'].includes(req.user.role)) return res.status(403).json({ message: 'Verify your identity before opening machine details.' });
  const installation = await Installation.findOne({ machine: machine._id }).select('customerName customerMobile installationDate serialNumber siteAddress serviceReport.engineerRemark').lean();
  const customer = await Customer.findOne({ machine: machine._id, deletedAt: null }).select('name mobile address email').lean();
  let linkedCustomer = null;
  if (['admin','service','sales','engineer'].includes(req.user.role)) {
    const linked = machine.salesCustomer ? await SalesCustomer.findOne({ _id: machine.salesCustomer, deletedAt: null }).select('name mobile address ownerName ownerMobile managerSameAsOwner managerName managerMobile location state district city pinCode') : machine.registeredCustomer ? await Customer.findOne({ _id: machine.registeredCustomer, deletedAt: null }).select('name mobile address ownerName ownerMobile managerSameAsOwner managerName managerMobile location state district city pinCode') : null;
    if (linked) linkedCustomer = { id: linked.id, name: linked.name, mobile: linked.mobile, address: linked.address, ownerName: linked.ownerName, ownerMobile: linked.ownerMobile, managerSameAsOwner: linked.managerSameAsOwner, managerName: linked.managerName, managerMobile: linked.managerMobile, location: linked.location, state: linked.state, district: linked.district, city: linked.city, pinCode: linked.pinCode };
  }
  machine.installationDate ||= installation?.installationDate;
  if (req.user.role === 'admin') Object.assign(machine, machineWarranty(machine));
  if (req.user.role === 'engineer' && machine.status === 'generated') {
    const assignment = await Machine.findById(machine._id).select('assignedEngineer installationRequest').lean();
    const order = assignment?.assignedEngineer ? null : await SalesOrder.findOne({ machines: machine._id }).select('engineer').lean();
    const assignee = assignment?.assignedEngineer || order?.engineer;
    if (assignee && String(assignee) !== String(req.user.id)) return res.status(403).json({ code: 'INSTALLATION_ASSIGNED_ELSEWHERE', message: 'This installation is assigned to another engineer.' });
    if (!linkedCustomer && assignment?.installationRequest) {
      const record = await InstallationRequest.findById(assignment.installationRequest).select('customerName mobile address location').lean();
      if (record) linkedCustomer = { name: record.customerName, mobile: record.mobile, address: record.address, location: record.location };
    }
    const access = await accessFor(req.user);
    machine.canSubmitInstallation = access['installation.submit'] === 'edit';
    machine.certificateRequired = Boolean(assignee);
    machine.installingEngineerName = req.user.name;
    const resources = visibleResources(machine.product && await Product.findById(machine.product).lean());
    for (const [key, permission] of [['preInstallationChecklist','documents.preinstallation'], ['packingList','documents.packing']]) if (access[permission] !== 'hidden' && resources[key] !== undefined) machine[key] = resources[key];
    if (access['installation.balance'] !== 'hidden') machine.pendingBalance = await installationBalance(machine, customer);
  }
  delete machine.product;
  delete machine.salesCustomer; delete machine.registeredCustomer;
  res.set('Cache-Control', 'private, no-store'); res.json({ machine, installation, customer, ...(linkedCustomer ? { linkedCustomer } : {}), ...(['admin','service','sales'].includes(req.user.role) && customer ? { details: await customerDetails('registered', customer._id, true, req.user.role === 'service' || (await accessFor(req.user))['finance.revenue'] !== 'hidden') } : {}) });
}));
router.post('/engineer/installation/start', authenticate, allowRoles('engineer'), [body('machineCode').isAlphanumeric().isLength({ max: 128 }), validate], asyncHandler(async (req, res) => {
  if ((await accessFor(req.user))['installation.submit'] !== 'edit') return res.status(403).json({ message: 'Installation submission is disabled for this account.' });
  const code = req.body.machineCode.toUpperCase();
  const machine = await Machine.findOne({ machineCode: code });
  if (!machine) return res.status(404).json({ message: 'Machine not found.' });
  if (machine.status !== 'generated') return res.status(409).json({ message: 'Installation is already completed.' });
  const order = await SalesOrder.findOne({ machines: machine._id }).select('engineer');
  const assignedEngineer = machine.assignedEngineer || order?.engineer;
  if (assignedEngineer && String(assignedEngineer) !== String(req.user.id)) return res.status(403).json({ code: 'INSTALLATION_ASSIGNED_ELSEWHERE', message: 'This installation is assigned to another engineer.' });
  if (assignedEngineer && String(assignedEngineer) === String(req.user.id)) {
    machine.assignedEngineer = req.user.id;
    machine.installationStatus = 'In progress';
    await machine.save();
  }
  const engineer = await Engineer.findOneAndUpdate({ _id: req.user.id, active: true, $or: [{ pendingInstallation: null }, { pendingInstallation: code }] }, { $set: { pendingInstallation: code } }, { new: true });
  if (!engineer) return res.status(409).json({ message: 'Finish your pending installation first.' });
  res.json({ machineCode: code });
}));
router.post('/machines/generate', authenticate, allowRoles('admin'), [body('quantity').isInt({ min: 1, max: 500 }), validate], asyncHandler(async (req, res) => {
  const quantity = Number(req.body.quantity);
  const machines = [];
  for (let i = 0; i < quantity; i += 1) {
    const machineCode = cleanCode();
    const qrUrl = publicLink(machineCode);
    machines.push({ machineCode, qrUrl, productType: req.body.productType || '', model: req.body.model || '' });
  }
  const created = await Machine.insertMany(machines);
  res.status(201).json({ machines: created.map((machine) => ({ id: machine.id, machineCode: machine.machineCode, qrUrl: machine.qrUrl })) });
}));

router.get('/machines', authenticate, allowRoles('admin', 'service'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageQuery(req);
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    const expression = searchRegex(req.query.search);
    filter.$or = [{ machineCode: expression }, { productType: expression }, { model: expression }, { serialNumber: expression }];
  }
  const [items, total] = await Promise.all([Machine.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Machine.countDocuments(filter)]);
  res.json({ items, page, limit, total });
}));

router.delete('/machines/:id', authenticate, allowRoles('admin'), [param('id').isMongoId(), validate], asyncHandler(async (req, res) => {
  const machine = await Machine.findById(req.params.id).select('_id');
  if (!machine) return res.status(404).json({ message: 'Machine not found.' });
  if (await SalesOrder.exists({ machines: machine._id })) return res.status(409).json({ message: 'This machine belongs to a sales order. It cannot be deleted because its QR and installation handoff must be retained.' });
  await Promise.all([
    Ticket.deleteMany({ machine: machine._id }),
    Customer.deleteMany({ machine: machine._id }),
    Installation.deleteMany({ machine: machine._id })
  ]);
  await machine.deleteOne();
  res.json({ message: 'Machine and its related records deleted.' });
}));

router.post('/installations', authenticate, allowRoles('admin', 'service', 'engineer'), [
  body().custom((_value, { req }) => { if (req.body.managerSameAsOwner === true) { req.body.managerName = req.body.ownerName; req.body.managerMobile = req.body.ownerMobile; } return true; }),
  body('managerSameAsOwner').optional().custom(value => typeof value === 'boolean').withMessage('Choose whether the manager is the same as the owner.'),
  body('machineCode').isAlphanumeric(),
  body('serialNumber').trim().notEmpty(),
  body('customerName').trim().notEmpty(),
  body('customerMobile').matches(/^\+?[0-9\s-]{10,16}$/),
  body('siteAddress').trim().notEmpty(),
  body('productType').trim().notEmpty(),
  body('photos').isArray({ min: 1 }),
  body('photos.*.url').isString().notEmpty(),
  body('reportType').isIn(['Installation', 'Service']),
  body('trainingRecipientName').if((_value, { req }) => req.body.certificate?.trainingGiven !== 'no').trim().notEmpty().isLength({ max: 120 }),
  body('trainingRecipientMobile').if((_value, { req }) => req.body.certificate?.trainingGiven !== 'no').matches(/^\+?[0-9\s-]{10,16}$/),
  body('managerName').trim().notEmpty().isLength({ max: 120 }),
  body('managerMobile').matches(/^\+?[0-9\s-]{10,16}$/),
  body('ownerName').trim().notEmpty().isLength({ max: 120 }),
  body('ownerMobile').matches(/^\+?[0-9\s-]{10,16}$/),
  body('mechanicName').trim().notEmpty().isLength({ max: 120 }),
  body('mechanicMobile').matches(/^\+?[0-9\s-]{10,16}$/),
  body('state').trim().notEmpty().isLength({ max: 120 }),
  body('district').trim().notEmpty().isLength({ max: 120 }),
  body('city').trim().notEmpty().isLength({ max: 120 }),
  body('pinCode').trim().matches(/^[A-Za-z0-9 -]{3,12}$/),
  body('location.latitude').isFloat({ min: -90, max: 90 }),
  body('location.longitude').isFloat({ min: -180, max: 180 }),
  body('invoiceNumber').optional().isString().trim().isLength({ max: 100 }),
  body('invoiceDate').optional({ values: 'falsy' }).isISO8601({ strict: true }),
  body('installationPhoto.filename').isString().matches(/^[a-f0-9]{32}\.(jpg|png|webp)$/),
  body('installationPhoto.url').isString().matches(/^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/),
  body('attendancePhoto.filename').if(body('attendancePhoto').exists()).isString().matches(/^[a-f0-9]{32}\.(jpg|png|webp)$/),
  body('attendancePhoto.url').if(body('attendancePhoto').exists()).isString().matches(/^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/),
  body('invoiceCopy.filename').optional().isString().matches(/^[a-f0-9]{32}\.pdf$/),
  body('invoiceCopy.url').optional().isString().matches(/^\/uploads\/[a-f0-9]{32}\.pdf$/),
  body('engineerRemark').if((_value, { req }) => req.user.role === 'engineer' || Boolean(req.body.engineerRemark)).isString().withMessage('Enter installation remarks.').bail().trim().notEmpty().withMessage('Enter installation remarks.').isLength({ max: 2000 }),
  body('installationDate').optional().isISO8601({ strict: true }),
  body('extendedWarranty').optional().custom(value => typeof value === 'boolean').withMessage('Choose Yes or No for extended warranty.'),
  body('customerRemark').optional().isString().trim().isLength({ max: 2000 }),
  body('reportText').optional({ values: 'falsy' }).isString().trim().isLength({ max: 5000 }),
  validate
], asyncHandler(async (req, res) => {
  const machine = await Machine.findOne({ machineCode: req.body.machineCode.toUpperCase() });
  if (!machine) return res.status(404).json({ message: 'Machine not found.' });
  if (typeof machine.extendedWarranty !== 'boolean' && req.user.role === 'engineer' && typeof req.body.extendedWarranty !== 'boolean') return res.status(422).json({ message: 'Choose Yes or No for extended warranty.' });
  const warrantyFromSales = typeof machine.extendedWarranty === 'boolean';
  const hasExtendedWarranty = warrantyFromSales ? machine.extendedWarranty : req.body.extendedWarranty === true;
  if (machine.status !== 'generated') return res.status(409).json({ message: 'Installation has already been recorded for this machine.' });
  const order = await SalesOrder.findOne({ machines: machine._id }).select('engineer machines installationStatus');
  const assignedEngineer = machine.assignedEngineer || order?.engineer;
  if (req.user.role === 'engineer' && assignedEngineer && String(assignedEngineer) !== String(req.user.id)) return res.status(403).json({ message: 'This installation is assigned to another engineer.' });
  const linkedCustomer = machine.salesCustomer ? await SalesCustomer.findOne({ _id: machine.salesCustomer, deletedAt: null }) : machine.registeredCustomer ? await Customer.findOne({ _id: machine.registeredCustomer, deletedAt: null }) : null;
  if ((machine.salesCustomer || machine.registeredCustomer) && !linkedCustomer) return res.status(409).json({ message: 'The customer linked to this order is no longer active. Contact admin.' });
  const engineerSubmission = req.user.role === 'engineer';
  if (engineerSubmission && (await accessFor(req.user))['installation.submit'] !== 'edit') return res.status(403).json({ message: 'Installation submission is disabled for this account.' });
  const certificateRequired = engineerSubmission && Boolean(assignedEngineer);
  const certificate = certificateRequired || req.body.certificate !== undefined ? commissioningCertificate(req.body.certificate) : null;
  const installation = await Installation.create({
    machine: machine._id, engineer: req.user.role === 'engineer' ? req.user.id : undefined, engineerName: req.user.name,
    installationDate: req.body.installationDate || new Date(), siteAddress: req.body.siteAddress, location: req.body.location,
    customerName: linkedCustomer?.name || req.body.customerName, customerMobile: (linkedCustomer?.mobile || req.body.customerMobile).replace(/\D/g, ''),
    serialNumber: (engineerSubmission && machine.serialNumber) || req.body.serialNumber, model: (engineerSubmission && machine.model) || req.body.model, productType: (engineerSubmission && machine.productType) || req.body.productType,
    ...(certificate ? { hasCommissioningCertificate: true, commissioningCertificate: {
      ...certificate,
      hardcopy: certificate.hardcopy ? await installationProof(req.user, certificate.hardcopy, 'Upload a valid certificate hardcopy.') : undefined,
      invoiceNumber: (engineerSubmission && machine.invoiceNumber) || req.body.invoiceNumber || '',
      invoiceDate: ((engineerSubmission && machine.invoiceDate) || req.body.invoiceDate) ? new Date((engineerSubmission && machine.invoiceDate) || req.body.invoiceDate).toISOString().slice(0, 10) : ''
    } } : {}),
    extendedWarranty: hasExtendedWarranty,
    extendedWarrantySource: warrantyFromSales ? 'sales' : 'installation',
    extendedWarrantyProof: hasExtendedWarranty && (!warrantyFromSales || req.body.extendedWarrantyProof) ? await installationProof(req.user, req.body.extendedWarrantyProof) : undefined,
    commissioningNotes: req.body.commissioningNotes, checklist: req.body.checklist || checklistDefaults.map((label) => ({ label, complete: true })),
    photos: req.body.photos || [],
    serviceReport: {
      reportType: req.body.reportType,
      managerSameAsOwner: req.body.managerSameAsOwner === true,
      trainingRecipientName: certificate?.trainingGiven === 'no' ? undefined : req.body.trainingRecipientName,
      trainingRecipientMobile: certificate?.trainingGiven === 'no' ? undefined : req.body.trainingRecipientMobile,
      managerName: req.body.managerName,
      managerMobile: req.body.managerMobile,
      ownerName: req.body.ownerName,
      ownerMobile: req.body.ownerMobile,
      mechanicName: req.body.mechanicName,
      mechanicMobile: req.body.mechanicMobile,
      state: req.body.state,
      district: req.body.district,
      city: req.body.city,
      pinCode: req.body.pinCode,
      location: req.body.location,
      installationPhoto: req.body.installationPhoto,
      attendancePhoto: req.body.attendancePhoto,
      invoiceCopy: req.body.invoiceCopy,
      engineerRemark: req.body.engineerRemark,
      customerRemark: req.body.customerRemark,
      reportText: req.body.reportText,
      submittedAt: new Date()
    }
  });
  if ((!engineerSubmission || !machine.invoiceNumber) && Object.hasOwn(req.body, 'invoiceNumber')) machine.invoiceNumber = req.body.invoiceNumber;
  if ((!engineerSubmission || !machine.invoiceDate) && Object.hasOwn(req.body, 'invoiceDate')) machine.invoiceDate = req.body.invoiceDate || null;
  machine.installationDate = installation.installationDate;
  if (!engineerSubmission || !machine.modelNumber) machine.modelNumber = installation.model;
  machine.installationStatus = 'Installed';
  machine.status = 'installed'; machine.serialNumber = installation.serialNumber; machine.model = installation.model; machine.productType = installation.productType;
  await machine.save();
  if (machine.salesCustomer && machine.product && machine.serialNumber) {
    const match = { product: machine.product, serialNumber: machine.serialNumber };
    const owner = await SalesCustomer.findOne({ _id: machine.salesCustomer, deletedAt: null, purchaseHistory: { $elemMatch: match } }).select('purchaseHistory');
    const purchase = owner?.purchaseHistory.find(item => String(item.product) === String(machine.product) && item.serialNumber === machine.serialNumber);
    if (purchase) {
      const expiry = machineWarranty({ purchaseDate: purchase.purchaseDate, installationDate: installation.installationDate }).warrantyExpiryDate;
      await SalesCustomer.updateOne({ _id: owner._id, deletedAt: null, purchaseHistory: { $elemMatch: { _id: purchase._id, purchaseDate: purchase.purchaseDate } } }, {
        $set: { 'purchaseHistory.$.installationDate': installation.installationDate, 'purchaseHistory.$.warrantyExpiryDate': expiry }
      });
    }
  }
  if (order && req.user.role === 'engineer') {
    const remaining = await Machine.countDocuments({ _id: { $in: order.machines }, status: { $ne: 'installed' } });
    order.installationStatus = remaining ? 'In progress' : 'Installed';
    order.status = order.installationStatus;
    await order.save();
  }
  if (linkedCustomer && req.user.role !== 'engineer') {
    const CustomerModel = machine.salesCustomer ? SalesCustomer : Customer;
    await CustomerModel.findOneAndUpdate({ _id: linkedCustomer._id, deletedAt: null }, { $set: { address: installation.siteAddress, location: installation.location, state: req.body.state, district: req.body.district, city: req.body.city, pinCode: req.body.pinCode } }, { runValidators: true });
  }
  await notifyBackOffice('Machine installation recorded', `${machine.machineCode} was installed by ${req.user.name}.`);
  const response = installation.toObject();
  delete response.extendedWarrantyProof;
  delete response.commissioningCertificate;
  res.status(201).json({ installation: response, reference: `INS-${installation.id.slice(-8).toUpperCase()}` });
}));

router.get('/installations/:id/certificate', authenticate, allowRoles('admin', 'service'), [param('id').isMongoId(), validate], asyncHandler(async (req, res) => {
  const record = await Installation.findById(req.params.id).select('customerName siteAddress productType model serialNumber installationDate engineerName serviceReport.engineerRemark serviceReport.customerRemark +commissioningCertificate').lean();
  if (!record?.commissioningCertificate) return res.status(404).json({ message: 'No commissioning certificate was recorded for this installation.' });
  const { _id, commissioningCertificate, installationDate, serviceReport, ...details } = record;
  const { hardcopy, ...certificate } = commissioningCertificate;
  res.set('Cache-Control', 'private, no-store').json({ ...details, ...certificate, hasHardcopy: Boolean(hardcopy), engineerRemark: serviceReport?.engineerRemark, customerRemark: serviceReport?.customerRemark, installationDate: new Date(installationDate).toISOString().slice(0, 10), reference: 'INS-' + String(_id).slice(-8).toUpperCase() });
}));

router.get('/installations', authenticate, allowRoles('admin', 'service'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageQuery(req);
  const filter = await installationFilter(req.query);
  const [items, total] = await Promise.all([
    Installation.find(filter).populate('machine', 'machineCode').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Installation.countDocuments(filter)
  ]);
  res.json({ items, page, limit, total });
}));

router.get('/customers', authenticate, allowRoles('admin', 'service'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageQuery(req);
  const filter = { deletedAt: null };
  if (req.query.search) {
    const expression = searchRegex(req.query.search);
    const matchingMachines = await Machine.distinct('_id', { machineCode: expression });
    filter.$or = [{ name: expression }, { mobile: expression }, { serialNumber: expression }, { machine: { $in: matchingMachines } }];
  }
  const [items, total] = await Promise.all([Customer.find(filter).populate('machine', 'machineCode').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Customer.countDocuments(filter)]);
  res.json({ items, page, limit, total });
}));

router.delete('/customers/:id', authenticate, allowRoles('admin'), [param('id').isMongoId(), validate], asyncHandler(async (req, res) => {
  const actor = await User.findById(req.user.id);
  if (!actor || actor.role !== 'admin') return res.status(403).json({ message: 'Admin access required.' });
  res.json(await deleteCustomer({ type: 'registered', id: req.params.id, actor }));
}));

router.post('/customers/register', authenticate, allowRoles('machine-enrollment'), [body('machineCode').isAlphanumeric(), body('name').trim().notEmpty(), body('mobile').matches(/^\+?[0-9\s-]{10,16}$/), body('serialNumber').trim().notEmpty(), body('purchaseDate').optional({ values: 'falsy' }).isISO8601({ strict: true }), validate], asyncHandler(async (req, res) => {
  const verified = await verifiedMachineSession(req.user, true);
  const machine = verified.machine;
  if (machine.machineCode !== req.body.machineCode.toUpperCase() || req.user.phoneHash !== phoneHash(req.body.mobile)) return res.status(403).json({ message: 'Registration must match the verified installation and phone.' });
  if (!machine) return res.status(404).json({ message: 'Machine not found.' });
  if (machine.status === 'generated') return res.status(409).json({ message: 'Please complete the machine installation before registration.' });
  if (machine.status === 'registered') return res.status(409).json({ message: 'This machine is already registered.' });
  const installation = await Installation.findOne({ machine: machine._id });
  if (installation && installation.serialNumber !== req.body.serialNumber) return res.status(422).json({ message: 'Serial number does not match the installation record.' });
  const crmCustomers = await SalesCustomer.find({ deletedAt: null }).select('_id mobile ownerMobile managerMobile userMobile contacts');
  const matchingCrmCustomers = crmCustomers.filter(customer => matchesPhone(customer, req.body.mobile));
  const customer = await Customer.create({
    machine: machine._id, name: req.body.name.trim(), mobile: phoneKey(req.body.mobile),
    serialNumber: req.body.serialNumber, model: req.body.model || machine.model, productType: req.body.productType || machine.productType,
    location: installation?.location, email: req.body.email, address: req.body.address, purchaseDate: req.body.purchaseDate || undefined, dealer: req.body.dealer
  });
  if (!machine.purchaseDate && customer.purchaseDate) machine.purchaseDate = customer.purchaseDate;
  machine.status = 'registered';
  machine.registeredCustomer = customer._id;
  if (!machine.salesCustomer && matchingCrmCustomers.length === 1) machine.salesCustomer = matchingCrmCustomers[0]._id;
  await machine.save();
  await notifyBackOffice('Customer registration completed', `${customer.name} registered machine ${machine.machineCode}.`);
  res.status(201).json({ customer: { name: customer.name, machineCode: machine.machineCode }, customerToken: tokenFor({ machine: machine._id, customerId: customer.id, role: 'machine-customer', identityVerified: req.user.identityVerified || 'otp', phoneHash: phoneHash(customer.mobile) }, '30m') });
}));

router.get('/customer/account', authenticate, asyncHandler(async (req, res) => {
  let identities = [];
  if (req.user.role === 'machine-customer') {
    const { machine, customer } = await verifiedMachineSession(req.user);
    if (machine.salesCustomer) {
      const owner = await SalesCustomer.findOne({ _id: machine.salesCustomer, deletedAt: null });
      if (!owner || !matchesPhoneHash(owner, req.user.phoneHash)) throw Object.assign(new Error('Customer verification no longer matches.'), { status: 403 });
      identities = [{ type: 'crm', record: owner }];
    } else identities = [{ type: 'registered', record: customer }];
  } else if (req.user.role === 'qr-customer' && ['otp', 'phone-match'].includes(req.user.identityVerified)) {
    const qr = await QrCode.findOne({ code: req.user.code, status: 'assigned', version: req.user.assignmentVersion, customerId: req.user.customerId, customerType: req.user.customerType });
    const Model = req.user.customerType === 'crm' ? SalesCustomer : Customer;
    const owner = qr && await Model.findOne({ _id: req.user.customerId, deletedAt: null });
    if (!owner || !await customerPhoneHashValid(owner, req.user.customerType, req.user.phoneHash)) throw Object.assign(new Error('Customer verification no longer matches this QR.'), { status: 403 });
    identities = [{ type: req.user.customerType, record: owner }];
  } else if (req.user.role === 'verified-customer') {
    identities = await companyIdentities(phoneHash(req.user.mobile));
  } else throw Object.assign(new Error('Verify your customer identity to view your account.'), { status: 403 });

  if (!identities.length) throw Object.assign(new Error('No customer records match this verified phone number.'), { status: 404 });
  const clauses = identities.map(({ type, record }) => ({ customer: record._id, customerType: type }));
  const quotations = await Quotation.find({ deletedAt: null, $or: clauses }).select('number createdAt items totals validUntil terms status approvedBy customer customerType').sort({ createdAt: -1 }).lean();
  const customerIds = identities.map(({ record }) => record._id);
  const machines = await Machine.find({ $or: [{ salesCustomer: { $in: customerIds } }, { registeredCustomer: { $in: customerIds } }, { _id: { $in: identities.filter(identity => identity.type === 'registered').map(identity => identity.record.machine).filter(Boolean) } }] }).select('machineCode qrUrl qrImage status productType model serialNumber quotation createdAt').sort({ createdAt: -1 }).lean();
  const quoteNumbers = new Map(quotations.map(quote => [String(quote._id), quote.number]));
  const quoteCodes = new Map();
  for (const machine of machines) {
    if (machine.quotation && machine.qrImage) {
      const key = String(machine.quotation);
      if (!quoteCodes.has(key)) quoteCodes.set(key, []);
      quoteCodes.get(key).push(machine);
    }
  }
  res.set('Cache-Control', 'private, no-store');
  res.json({
    customers: identities.map(({ type, record }) => ({ _id: record._id, recordType: type, name: record.name, mobile: record.mobile, address: record.address, purchaseHistory: type === 'crm' ? (record.purchaseHistory || []).map(item => ({ _id: item._id, productName: item.productName, quantity: item.quantity, purchaseDate: item.purchaseDate, serialNumber: item.serialNumber, modelNumber: item.modelNumber })) : [] })),
    quotations: quotations.map(quote => ({ ...quote, qrCodes: quoteCodes.get(String(quote._id)) || [] })),
    machines: machines.map(machine => ({ ...machine, quotationNumber: quoteNumbers.get(String(machine.quotation)) || '' }))
  });
}));

function customerMachine(req, res, next) {
  authenticate(req, res, () => {
    serviceTicketSession(req.user, req.body?.machineId || req.query?.machineId).then(({ machine, customer, customerType, products }) => { req.customerMachine = machine ? String(machine._id) : null; req.verifiedMachine = machine; req.verifiedCustomer = customer; req.serviceCustomerType = customerType; req.serviceProducts = products; next(); }).catch(next);
  });
}
router.get('/tickets/products', customerMachine, asyncHandler(async (req, res) => {
  const customer = req.verifiedCustomer;
  const installation = req.customerMachine && await Installation.findOne({ machine: req.customerMachine }).select('siteAddress serviceReport.mechanicName serviceReport.mechanicMobile').lean();
  const operatorName = customer?.userName || installation?.serviceReport?.mechanicName;
  const operatorMobile = customer?.userMobile || installation?.serviceReport?.mechanicMobile;
  res.set('Cache-Control', 'private, no-store').json({ items: req.serviceProducts, defaults: {
    operatorName, operatorMobile, serviceAddress: installation?.siteAddress || customer?.address
  } });
}));
router.post('/tickets/video', customerMachine, ticketVideoUpload, asyncHandler(async (req, res) => {
  if (!req.customerMachine || !req.verifiedCustomer) return res.status(403).json({ message: 'Select a linked machine before uploading a video.' });
  res.status(201).json({ file: await storeTicketVideo(req.verifiedCustomer._id, req.file) });
}));
router.get('/tickets/:id/video', authenticate, allowRoles('admin', 'service', 'engineer'), [param('id').isMongoId(), validate], asyncHandler(async (req, res, next) => {
  const filter = { _id: req.params.id, ...(req.user.role === 'engineer' ? { assignedEngineer: req.user.id } : {}) };
  const ticket = await Ticket.findOne(filter).select('+complaintVideo').lean();
  sendTicketVideo(res, next, ticket?.complaintVideo);
}));
router.post('/tickets', customerMachine, [
  body('operatorName').optional().isString().bail().trim().isLength({ min: 1, max: 120 }).withMessage('Enter the operator or technician name.'),
  body('operatorMobile').optional().isString().bail().trim().matches(/^\+?[0-9\s-]{10,16}$/).withMessage('Enter a valid operator or technician number.'),
  body('serviceAddress').optional().isString().bail().trim().isLength({ max: 1000 }).withMessage('Keep the service address under 1000 characters.'),
  body('affectedMachineIds').optional().isArray({ min: 1, max: 25 }).withMessage('Select between 1 and 25 affected products.'),
  body('affectedMachineIds.*').isMongoId().withMessage('Choose a valid product.'),
  body('priority').optional().isIn(['Low', 'Medium', 'High']),
  body('complaintVideo').optional().isString().isLength({ max: 70 }),
  body('issueCategory').isIn(['Error code', 'Not starting', 'Noise', 'Performance', 'Other']),
  body('description').trim().isLength({ min: 5, max: 3000 }), validate
], asyncHandler(async (req, res) => {
  if (String(req.body.machineId) !== String(req.customerMachine)) return res.status(403).json({ message: 'This session cannot create a ticket for another machine.' });
  const machine = await Machine.findById(req.customerMachine);
  if (!machine) return res.status(404).json({ message: 'No installed product is linked to this account.' });
  const customer = req.verifiedCustomer;
  if (!customer) return res.status(404).json({ message: 'Customer registration not found.' });
  const selectedIds = req.body.affectedMachineIds || [String(machine._id)];
  if (new Set(selectedIds).size !== selectedIds.length) return res.status(422).json({ message: 'Select each product only once.' });
  const owned = req.serviceProducts;
  const products = selectedIds.map(id => owned.find(product => String(product._id) === id));
  if (products.some(product => !product)) return res.status(403).json({ message: 'Choose products linked to your verified customer account.' });
  const idempotencyKey = req.get('Idempotency-Key');
  if (idempotencyKey) {
    const existingTicket = await Ticket.findOne({ idempotencyKey }).select('machine ticketNumber status createdAt').lean();
    if (existingTicket) {
      if (String(existingTicket.machine) !== String(machine._id)) return res.status(409).json({ message: 'This submission key was already used for another machine.' });
      return res.status(200).json({ ticket: { ticketNumber: existingTicket.ticketNumber, status: existingTicket.status, createdAt: existingTicket.createdAt } });
    }
  }
  let ticket;
  try {
    ticket = await Ticket.create({
      machine: machine._id, ...(req.serviceCustomerType === 'crm' ? { salesCustomer: customer._id } : { customer: customer._id }), machineType: products[0].productType || machine.productType,
      affectedProducts: products.map(serviceProductSnapshot),
      operatorName: req.body.operatorName, operatorMobile: req.body.operatorMobile, serviceAddress: req.body.serviceAddress,
      requestLocation: req.user.role === 'company-customer' ? req.user.scanLocation : undefined,
      issueCategory: req.body.issueCategory, description: req.body.description, errorCode: req.body.errorCode,
      photos: req.body.photos || [], complaintVideo: req.body.complaintVideo ? await verifyTicketVideo(customer._id, req.body.complaintVideo) : undefined, priority: req.body.priority || 'Medium',
      idempotencyKey: idempotencyKey || undefined,
      statusHistory: [{ status: 'Open', note: 'Ticket created', changedBy: 'Customer' }],
      auditTrail: [{ action: 'created', message: 'Ticket created by customer', changedBy: 'Customer' }]
    });
    ticket.ticketNumber = `TKT-${new Date().getFullYear()}-${ticket.id.slice(-6).toUpperCase()}`;
    await ticket.save();
  } catch (error) {
    if (error.code !== 11000 || !idempotencyKey) throw error;
    ticket = await Ticket.findOne({ idempotencyKey });
    if (!ticket || String(ticket.machine) !== String(machine._id)) return res.status(409).json({ message: 'This submission key was already used.' });
    return res.status(200).json({ ticket: { ticketNumber: ticket.ticketNumber, status: ticket.status, createdAt: ticket.createdAt } });
  }
  await Promise.all([
    notifyBackOffice(`New service ticket ${ticket.ticketNumber}`, `${customer.name}: ${ticket.issueCategory} — ${ticket.description}`),
    sendCustomerConfirmation(ticket.ticketNumber, customer.mobile)
  ]);
  res.status(201).json({ ticket: { ticketNumber: ticket.ticketNumber, status: ticket.status, createdAt: ticket.createdAt } });
}));

router.get('/tickets/mine', customerMachine, asyncHandler(async (req, res) => {
  const filter = req.user.role === 'company-customer' ? { $or: [{ machine: { $in: req.serviceProducts.map(p => p._id) } }, { 'affectedProducts.machine': { $in: req.serviceProducts.map(p => p._id) } }] } : req.user.role === 'qr-customer' ? (req.serviceCustomerType === 'crm' ? { salesCustomer: req.verifiedCustomer._id } : { customer: req.verifiedCustomer._id }) : { $or: [{ machine: req.customerMachine }, { 'affectedProducts.machine': req.customerMachine }] };
  const tickets = await Ticket.find(filter).select('ticketNumber issueCategory description priority status statusHistory affectedProducts assignedEngineer createdAt updatedAt').populate('assignedEngineer', 'name').sort({ createdAt: -1 }).lean();
  res.json({ items: tickets });
}));

router.get('/engineer/attendance', authenticate, allowRoles('engineer'), requireAccess('attendance.page'), asyncHandler(async (req, res) => {
  const dateKey = istDateKey(new Date());
  const [today, items] = await Promise.all([
    EngineerAttendanceRecord.findOne({ engineer: req.user.id, dateKey }).lean(),
    EngineerAttendanceRecord.find({ engineer: req.user.id }).sort({ punchOutAt: -1 }).limit(100).lean()
  ]);
  res.json({ today, items });
}));

router.post('/engineer/attendance/punch-out', authenticate, allowRoles('engineer'), requireAccess('attendance.page'), requireAccess('attendance.punch', 'edit'), [
  body('location.latitude').isFloat({ min: -90, max: 90 }),
  body('location.longitude').isFloat({ min: -180, max: 180 }),
  body('punchOutPhoto.filename').isString().matches(/^[a-f0-9]{32}\.(jpg|png|webp)$/),
  body('punchOutPhoto.url').isString().matches(/^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/),
  validate
], asyncHandler(async (req, res) => {
  if (await AttendanceProfile.exists({ employee: req.user.id, 'locationRestriction.enabled': true })) return res.status(409).json({ message: 'Use daily attendance to punch out with your assigned location and selfie.' });
  const dateKey = istDateKey(new Date());
  try {
    const record = await EngineerAttendanceRecord.create({
      engineer: req.user.id,
      engineerName: req.user.name,
      dateKey,
      punchOutAt: new Date(),
      punchOutLocation: { latitude: Number(req.body.location.latitude), longitude: Number(req.body.location.longitude), name: 'Captured location' },
      punchOutPhoto: req.body.punchOutPhoto
    });
    res.status(201).json({ today: record });
  } catch (error) {
    if (error?.code === 11000) throw Object.assign(new Error('You have already punched out today.'), { status: 409 });
    throw error;
  }
}));

router.get('/admin/engineer-attendance', authenticate, allowRoles('admin'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageQuery(req);
  const [items, total] = await Promise.all([
    EngineerAttendanceRecord.find({ employeeRole: { $ne: 'sales' }, 'punchOutPhoto.url': { $exists: true } }).sort({ punchOutAt: -1 }).skip(skip).limit(limit).lean(),
    EngineerAttendanceRecord.countDocuments({ employeeRole: { $ne: 'sales' }, 'punchOutPhoto.url': { $exists: true } })
  ]);
  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
}));

router.get('/engineer/tickets', authenticate, allowRoles('engineer'), asyncHandler(async (req, res) => {
  if (!(await Engineer.exists({ _id: req.user.id, active: true }))) return res.status(403).json({ message: 'Your engineer account is not active.' });
  const items = await Ticket.find({ assignedEngineer: req.user.id }).select('+complaintVideo')
    .populate('machine', 'machineCode productType model serialNumber installationDate manufacturingDate coverageStatus')
    .populate('customer', 'name mobile address')
    .sort({ updatedAt: -1 })
    .lean();
  await attachTicketCustomers(items);
  res.json({ items: items.map(({ complaintVideo, ...ticket }) => ({ ...ticket, hasComplaintVideo: Boolean(complaintVideo) })) });
}));

router.post('/engineer/tickets/:id/report', authenticate, allowRoles('engineer'), [
  param('id').isMongoId(),
  body('reportType').optional().isIn(['Installation', 'Service']),
  body('reportText').optional().isString().trim().notEmpty().isLength({ max: 5000 }),
  body('diagnosis').optional().isString().trim().notEmpty().isLength({ max: 1000 }),
  body('workDone').optional().isString().trim().notEmpty().isLength({ max: 2500 }),
  body('partsUsed').optional().isString().trim().isLength({ max: 500 }),
  body('followUp').optional().isString().trim().isLength({ max: 500 }),
  body('outcome').optional().isIn(['In progress', 'Resolved', 'Follow-up required']),
  body().custom((_value, { req }) => { if (!req.body.reportText && (!req.body.diagnosis || !req.body.workDone)) throw new Error('Enter the diagnosis and work carried out.'); if (req.body.outcome === 'Follow-up required' && !req.body.followUp?.trim()) throw new Error('Describe the required follow-up.'); return true; }),
  body('latitude').optional().isFloat({ min: -90, max: 90 }),
  body('longitude').optional().isFloat({ min: -180, max: 180 }),
  body().custom((_value, { req }) => { if ((req.body.latitude != null) !== (req.body.longitude != null)) throw new Error('Provide both coordinates together.'); return true; }),
  body('attendancePhoto.filename').if(body('attendancePhoto').exists()).isString().matches(/^[a-f0-9]{32}\.(jpg|png|webp)$/),
  body('attendancePhoto.url').if(body('attendancePhoto').exists()).isString().matches(/^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/),
  validate
], asyncHandler(async (req, res) => {
  const engineer = await Engineer.findOne({ _id: req.user.id, active: true }).select('name').lean();
  if (!engineer) return res.status(403).json({ message: 'Your engineer account is not active.' });
  const ticket = await Ticket.findOne({ _id: req.params.id, assignedEngineer: req.user.id });
  if (!ticket) return res.status(404).json({ message: 'This service request is not assigned to your engineer account.' });
  if (ticket.status === 'Closed' || ticket.status === 'Resolved') {
    return res.status(409).json({ message: 'A service report cannot be added to a resolved or closed request.' });
  }
  const customer = ticket.salesCustomer ? await SalesCustomer.findById(ticket.salesCustomer) : await Customer.findById(ticket.customer);
  const installation = await Installation.findOne({ machine: ticket.machine }).lean();
  const saved = installation?.serviceReport || {};
  const input = { ...req.body };
  let template;
  if (input.template !== undefined) {
    const parsed = serviceReportTemplate.safeParse(input.template);
    if (!parsed.success) return res.status(422).json({ message: 'Check the service report field ' + parsed.error.issues[0].path.join('.') + '.' });
    input.outcome = outcomeForCall(parsed.data.callStatus);
    if (input.outcome === 'Follow-up required' && !input.followUp?.trim()) return res.status(422).json({ message: 'Describe the required follow-up.' });
    if (!input.diagnosis || !input.workDone) return res.status(422).json({ message: 'Enter the problem diagnosed and action taken.' });
    template = { ...parsed.data, ticketNumber: ticket.ticketNumber };
  }
  const reportText = input.reportText || [`Diagnosis: ${input.diagnosis}`, `Work carried out: ${input.workDone}`, input.partsUsed && `Parts / consumables: ${input.partsUsed}`, input.followUp && `Follow-up: ${input.followUp}`].filter(Boolean).join('\n\n');
  const location = input.latitude != null ? { latitude: Number(input.latitude), longitude: Number(input.longitude) } : customer?.location?.latitude != null && customer?.location?.longitude != null ? customer.location : installation?.location;
  ticket.serviceReport = {
    submittedByName: engineer.name, submittedBy: engineer._id, reportType: input.reportType || 'Service',
    ...Object.fromEntries(['ownerName', 'ownerMobile', 'managerName', 'managerMobile', 'state', 'district', 'city', 'pinCode'].map(key => [key, customer?.[key] || saved[key] || input[key] || undefined])),
    trainingRecipientName: saved.trainingRecipientName || input.trainingRecipientName,
    trainingRecipientMobile: saved.trainingRecipientMobile || input.trainingRecipientMobile,
    mechanicName: saved.mechanicName || input.mechanicName, mechanicMobile: saved.mechanicMobile || input.mechanicMobile,
    siteAddress: ticket.serviceAddress || customer?.address || installation?.siteAddress, location,
    template,
    diagnosis: input.diagnosis, workDone: input.workDone, partsUsed: input.partsUsed, followUp: input.followUp, outcome: input.outcome,
    reportText, attendancePhoto: input.attendancePhoto, submittedAt: new Date()
  };
  if (input.outcome) {
    const nextStatus = input.outcome === 'Resolved' ? 'Resolved' : 'In Progress';
    if (ticket.status !== nextStatus) {
      ticket.status = nextStatus;
      ticket.statusHistory.push({ status: nextStatus, note: input.followUp || '', changedBy: engineer.name, at: new Date() });
    }
    if (nextStatus === 'Resolved') ticket.resolutionNotes = input.workDone || reportText;
  }
  ticket.auditTrail.push({ action: 'service-report', message: `Service report submitted${input.outcome ? ': ' + input.outcome : ''}`, changedBy: engineer.name });
  await ticket.save();
  res.status(201).json({ ticket: { id: ticket.id, serviceReport: ticket.serviceReport } });
}));

router.patch('/engineer/tickets/:id/status', authenticate, allowRoles('engineer'), [
  param('id').isMongoId(),
  body('status').isIn(['In Progress', 'Resolved']),
  body('note').optional().trim().isLength({ max: 2000 }),
  validate
], asyncHandler(async (req, res) => {
  const engineer = await Engineer.findOne({ _id: req.user.id, active: true }).select('name').lean();
  if (!engineer) return res.status(403).json({ message: 'Your engineer account is not active.' });
  const ticket = await Ticket.findOne({ _id: req.params.id, assignedEngineer: engineer._id })
    .populate('machine', 'machineCode productType model serialNumber installationDate manufacturingDate coverageStatus')
    .populate('customer', 'name mobile');
  if (!ticket) return res.status(404).json({ message: 'This service request is not assigned to your engineer account.' });
  if (ticket.status === 'Closed' || ticket.status === 'Resolved') {
    return res.status(409).json({ message: 'This service request is already resolved or closed.' });
  }
  const previousStatus = ticket.status;
  const note = req.body.note?.trim() || '';
  ticket.status = req.body.status;
  ticket.statusHistory.push({ status: req.body.status, note, changedBy: engineer.name, at: new Date() });
  ticket.auditTrail.push({
    action: 'status',
    message: `Status changed from ${previousStatus} to ${req.body.status}${note ? `: ${note}` : ''}`,
    changedBy: engineer.name
  });
  await ticket.save();
  await notifyBackOffice(`Ticket ${ticket.ticketNumber} updated by engineer`, `${engineer.name} changed ${ticket.ticketNumber} from ${previousStatus} to ${req.body.status}.${note ? ` Note: ${note}` : ''}`);
  res.json({ ticket });
}));

router.get('/tickets', authenticate, allowRoles('admin', 'service'), asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageQuery(req);
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    const expression = searchRegex(req.query.search);
    const related = await relatedSearchIds(expression);
    filter.$or = [{ ticketNumber: expression }, { description: expression }, { machine: { $in: related.machines } }, { customer: { $in: related.customers } }];
  }
  const [items, total] = await Promise.all([
    Ticket.find(filter).populate('machine', 'machineCode productType model serialNumber installationDate manufacturingDate coverageStatus').populate('customer', 'name mobile').populate('assignedTo', 'name').populate('assignedEngineer', 'name mobile').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Ticket.countDocuments(filter)
  ]);
  await attachTicketCustomers(items);
  res.json({ items, page, limit, total });
}));

router.get('/tickets/:id', authenticate, allowRoles('admin', 'service'), [param('id').isMongoId(), validate], asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id).select('+complaintVideo')
    .populate('machine', 'machineCode status productType model serialNumber createdAt')
    .populate('customer', 'name mobile email address')
    .populate('assignedTo', 'name email role')
    .populate('assignedEngineer', 'name mobile')
    .lean();
  if (!ticket) return res.status(404).json({ message: 'Ticket not found.' });
  await attachTicketCustomers([ticket]);
  const [installation, customer, machineTickets] = await Promise.all([
    Installation.findOne({ machine: ticket.machine._id }).select('engineerName installationDate siteAddress serialNumber model productType commissioningNotes photos checklist serviceReport.engineerRemark serviceReport.invoiceCopy').lean(),
    Customer.findOne({ machine: ticket.machine._id }).select('name mobile email address purchaseDate dealer createdAt').lean(),
    Ticket.find({ $or: [{ machine: ticket.machine._id }, { 'affectedProducts.machine': ticket.machine._id }] }).select('ticketNumber issueCategory priority status createdAt').sort({ createdAt: -1 }).limit(20).lean()
  ]);
  const { complaintVideo, ...ticketDetail } = ticket;
  res.json({
    ticket: { ...ticketDetail, hasComplaintVideo: Boolean(complaintVideo) },
    machineHistory: {
      machine: ticket.machine,
      installation,
      customer,
      tickets: machineTickets
    }
  });
}));

router.patch('/tickets/:id', authenticate, allowRoles('admin', 'service'), [
  param('id').isMongoId(),
  body('status').optional().isIn(['Open', 'Assigned', 'In Progress', 'Resolved', 'Closed']),
  body('assignedTo').optional({ nullable: true }).isMongoId(),
  body('assignedEngineer').optional({ nullable: true }).isMongoId(),
  body('internalNote').optional().trim().isLength({ max: 2000 }),
  body('resolutionNotes').optional().trim().isLength({ max: 3000 }),
  validate
], asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) return res.status(404).json({ message: 'Ticket not found.' });
  if (req.body.assignedTo && req.body.assignedEngineer) return res.status(422).json({ message: 'Assign this ticket to either a service user or a field engineer, not both.' });
  const auditEntries = [];
  let assignmentNotification;
  if (req.body.status && ticket.status !== req.body.status) {
    const previousStatus = ticket.status;
    ticket.status = req.body.status;
    ticket.statusHistory.push({ status: req.body.status, note: '', changedBy: req.user.name, at: new Date() });
    auditEntries.push({ action: 'status', message: `Status changed from ${previousStatus} to ${req.body.status}`, changedBy: req.user.name });
  }
  if (Object.hasOwn(req.body, 'assignedTo')) {
    const nextAssignee = req.body.assignedTo || null;
    if (nextAssignee) {
      const assignee = await User.findById(nextAssignee).select('name role').lean();
      if (!assignee || assignee.role !== 'service') return res.status(422).json({ message: 'Choose an active service team member to assign this ticket.' });
      const previousAssignee = ticket.assignedTo ? String(ticket.assignedTo) : '';
      const assignmentChanged = previousAssignee !== String(assignee._id);
      ticket.assignedTo = assignee._id;
      if (assignmentChanged) {
        auditEntries.push({ action: 'assignment', message: `Assigned to ${assignee.name}`, changedBy: req.user.name });
      }
      if (ticket.assignedEngineer) {
        auditEntries.push({ action: 'assignment', message: 'Field engineer assignment replaced by service team assignment', changedBy: req.user.name });
        ticket.assignedEngineer = undefined;
      }
      if (ticket.status === 'Open') {
        ticket.status = 'Assigned';
        ticket.statusHistory.push({ status: 'Assigned', note: '', changedBy: req.user.name, at: new Date() });
        auditEntries.push({ action: 'status', message: 'Status changed from Open to Assigned', changedBy: req.user.name });
      }
    } else if (ticket.assignedTo) {
      ticket.assignedTo = undefined;
      auditEntries.push({ action: 'assignment', message: 'Assignment cleared', changedBy: req.user.name });
    }
  }
  if (Object.hasOwn(req.body, 'assignedEngineer')) {
    const nextEngineerId = req.body.assignedEngineer || null;
    if (nextEngineerId) {
      const engineer = await Engineer.findOne({ _id: nextEngineerId, active: true }).select('name mobile').lean();
      if (!engineer) return res.status(422).json({ message: 'Choose an active field engineer to assign this ticket.' });
      const previousEngineer = ticket.assignedEngineer ? String(ticket.assignedEngineer) : '';
      ticket.assignedEngineer = engineer._id;
      if (previousEngineer !== String(engineer._id)) {
        const assignedMachine = await Machine.findById(ticket.machine).select('machineCode').lean();
        if (!assignedMachine) return res.status(404).json({ message: 'The machine for this ticket could not be found.' });
        auditEntries.push({ action: 'assignment', message: `Assigned to field engineer ${engineer.name} (${engineer.mobile})`, changedBy: req.user.name });
        assignmentNotification = { mobile: engineer.mobile, engineerName: engineer.name, ticketNumber: ticket.ticketNumber, machineCode: assignedMachine.machineCode, issueCategory: ticket.issueCategory };
      }
      if (ticket.assignedTo) {
        auditEntries.push({ action: 'assignment', message: 'Service team assignment replaced by field engineer assignment', changedBy: req.user.name });
        ticket.assignedTo = undefined;
      }
      if (ticket.status === 'Open') {
        ticket.status = 'Assigned';
        ticket.statusHistory.push({ status: 'Assigned', note: '', changedBy: req.user.name, at: new Date() });
        auditEntries.push({ action: 'status', message: 'Status changed from Open to Assigned', changedBy: req.user.name });
      }
    } else if (ticket.assignedEngineer) {
      ticket.assignedEngineer = undefined;
      auditEntries.push({ action: 'assignment', message: 'Field engineer assignment cleared', changedBy: req.user.name });
    }
  }
  if (req.body.internalNote?.trim()) {
    auditEntries.push({ action: 'note', message: req.body.internalNote.trim(), changedBy: req.user.name });
  }
  if (req.body.resolutionNotes !== undefined) {
    const notes = req.body.resolutionNotes.trim();
    if (ticket.resolutionNotes !== notes && notes) auditEntries.push({ action: 'resolution', message: 'Resolution notes updated', changedBy: req.user.name });
    ticket.resolutionNotes = notes;
  }
  ticket.auditTrail.push(...auditEntries);
  await ticket.save();
  const [updated, notification] = await Promise.all([
    Ticket.findById(ticket._id).populate('assignedTo', 'name email role').populate('assignedEngineer', 'name mobile').populate('machine', 'machineCode').lean(),
    assignmentNotification ? notifyEngineerAssignment(assignmentNotification) : Promise.resolve(null)
  ]);
  if (assignmentNotification) {
    const customer = ticket.salesCustomer ? await SalesCustomer.findById(ticket.salesCustomer) : await Customer.findById(ticket.customer);
    await EngineerNotification.create({ engineer: ticket.assignedEngineer, type: 'service', ticket: ticket._id, ticketNumber: ticket.ticketNumber, title: 'Service ticket assigned', message: `${ticket.ticketNumber}: ${ticket.issueCategory}`, customerName: customer?.name || 'Customer', address: customer?.address || '', qrNumbers: [assignmentNotification.machineCode] });
  }
  if (assignmentNotification) await notifyBackOffice(`Ticket ${ticket.ticketNumber} assigned to engineer`, `${assignmentNotification.engineerName} (${assignmentNotification.mobile}) has been assigned to ${ticket.ticketNumber}.`);
  res.json({ ticket: updated, ...(notification ? { engineerNotification: notification } : {}) });
}));

router.delete('/tickets/:id', authenticate, allowRoles('admin'), [param('id').isMongoId(), validate], asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) return res.status(404).json({ message: 'Ticket not found.' });
  await ticket.deleteOne();
  res.json({ message: 'Service ticket deleted.' });
}));

router.get('/machines/:id/history', authenticate, allowRoles('admin', 'service'), [
  param('id').isMongoId(), validate
], asyncHandler(async (req, res) => {
  const machine = await Machine.findById(req.params.id).select('machineCode qrUrl status productType model serialNumber createdAt').lean();
  if (!machine) return res.status(404).json({ message: 'Machine not found.' });
  const [installation, customer, tickets] = await Promise.all([
    Installation.findOne({ machine: machine._id }).select('engineerName installationDate siteAddress serialNumber model productType commissioningNotes photos checklist serviceReport.engineerRemark serviceReport.invoiceCopy').lean(),
    Customer.findOne({ machine: machine._id }).select('name mobile email address purchaseDate dealer createdAt').lean(),
    Ticket.find({ $or: [{ machine: machine._id }, { 'affectedProducts.machine': machine._id }] }).select('ticketNumber issueCategory priority status createdAt').sort({ createdAt: -1 }).limit(20).lean()
  ]);
  res.json({ machine, installation, customer, tickets });
}));

router.get('/users', authenticate, allowRoles('admin'), asyncHandler(async (_req, res) => {
  const users = await User.find({ deletedAt: null, active: { $ne: false } }).select('name email role department systemAdmin createdAt').sort({ name: 1 }).lean();
  res.json({ items: users });
}));
router.get('/service-users', authenticate, allowRoles('admin', 'service'), asyncHandler(async (_req, res) => {
  const users = await User.find({ role: 'service', deletedAt: null, active: { $ne: false } }).select('name email role').sort({ name: 1 }).lean();
  res.json({ items: users });
}));
router.get('/assignment-options', authenticate, allowRoles('admin', 'service'), asyncHandler(async (_req, res) => {
  const [serviceUsers, engineers] = await Promise.all([
    User.find({ role: 'service', deletedAt: null, active: { $ne: false } }).select('name email role').sort({ name: 1 }).lean(),
    Engineer.find({ active: true }).select('name mobile').sort({ name: 1 }).lean()
  ]);
  res.json({ serviceUsers, engineers });
}));
router.post('/users', authenticate, allowRoles('admin'), [body('name').trim().notEmpty(), body('email').isEmail().normalizeEmail(), body('password').isLength({ min: 12 }), body('role').isIn(['admin', 'service', 'sales', 'it', 'purchase']), validate], asyncHandler(async (req, res) => {
  const department = { admin: 'Admin', service: 'Service', sales: 'Sales', it: 'IT', purchase: 'Purchase' }[req.body.role];
  const role = ['it', 'purchase'].includes(req.body.role) ? 'service' : req.body.role;
  const user = await User.create({ name: req.body.name, email: req.body.email, passwordHash: await User.hashPassword(req.body.password), role, department });
  res.status(201).json({ user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department } });
}));

router.patch('/users/:id/password', authenticate, allowRoles('admin'), [
  param('id').isMongoId().withMessage('Choose a valid team member.'),
  body('password').isString().isLength({ min: 12, max: 72 }).withMessage('Use a password between 12 and 72 characters.')
    .custom(value => Buffer.byteLength(value, 'utf8') <= 72).withMessage('Password must be at most 72 UTF-8 bytes.'),
  validate
], asyncHandler(async (req, res) => {
  const actor = await User.findById(req.user.id).select('role');
  if (!actor || actor.role !== 'admin') return res.status(403).json({ message: 'Admin access required to change team passwords.' });
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: 'Team member not found.' });
  user.passwordHash = await User.hashPassword(req.body.password);
  await user.save();
  res.json({ message: 'Password updated successfully.' });
}));
router.get('/engineers', authenticate, allowRoles('admin'), asyncHandler(async (_req, res) => {
  const engineers = await Engineer.find({ deletedAt: null }).select('name mobile active passwordHash').sort({ name: 1 }).lean();
  res.json({ items: engineers.map(({ passwordHash, ...engineer }) => ({ ...engineer, passwordConfigured: Boolean(passwordHash) })) });
}));
router.post('/engineers', authenticate, allowRoles('admin'), [
  body('name').trim().notEmpty(),
  body('mobile').matches(/^\+?[0-9\s-]{10,16}$/),
  body('password').isLength({ min: 8, max: 128 }),
  validate
], asyncHandler(async (req, res) => {
  const mobileVariants = engineerMobileVariants(req.body.mobile);
  if (await Engineer.exists({ mobile: { $in: mobileVariants } })) {
    return res.status(409).json({ message: 'An engineer with this mobile number already exists.' });
  }
  const engineer = await Engineer.create({
    name: req.body.name.trim(),
    mobile: mobileVariants[0],
    passwordHash: await bcrypt.hash(req.body.password, 12)
  });
  res.status(201).json({ engineer: { id: engineer.id, name: engineer.name, mobile: engineer.mobile, active: engineer.active, passwordConfigured: true } });
}));
router.patch('/engineers/:id/password', authenticate, allowRoles('admin'), [
  param('id').isMongoId(),
  body('password').isLength({ min: 8, max: 128 }),
  validate
], asyncHandler(async (req, res) => {
  const engineer = await Engineer.findById(req.params.id);
  if (!engineer) return res.status(404).json({ message: 'Engineer not found.' });
  engineer.passwordHash = await bcrypt.hash(req.body.password, 12);
  await engineer.save();
  res.json({ message: 'Engineer password updated.' });
}));

router.get('/management-dashboard', authenticate, allowRoles('admin', 'service'), [
  query('from').isString().custom(isValidDateKey),
  query('to').isString().custom(isValidDateKey),
  validate
], asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  if (from > to) return res.status(422).json({ message: 'The start date must be on or before the end date.' });
  const range = dashboardDateKeys(from, to);
  const dateFilter = { $gte: range.start, $lt: range.end };
  const periodMatch = (field) => ({ [field]: dateFilter });
  const [ticketStatusCounts, installationCount, pendingMachines, createdMachines, recentInstallations, ticketTrend, installationTrend] = await Promise.all([
    Ticket.aggregate([
      { $match: periodMatch('createdAt') },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Installation.countDocuments(periodMatch('installationDate')),
    Machine.countDocuments({ ...periodMatch('createdAt'), status: 'generated' }),
    Machine.countDocuments(periodMatch('createdAt')),
    Installation.find(periodMatch('installationDate'))
      .populate('machine', 'machineCode')
      .sort({ installationDate: -1 })
      .limit(10)
      .lean(),
    Ticket.aggregate([
      { $match: periodMatch('createdAt') },
      { $group: { _id: { $dateToString: { format: range.bucket === 'day' ? '%Y-%m-%d' : '%Y-%m', date: '$createdAt', timezone: 'Asia/Kolkata' } }, count: { $sum: 1 } } }
    ]),
    Installation.aggregate([
      { $match: periodMatch('installationDate') },
      { $group: { _id: { $dateToString: { format: range.bucket === 'day' ? '%Y-%m-%d' : '%Y-%m', date: '$installationDate', timezone: 'Asia/Kolkata' } }, count: { $sum: 1 } } }
    ])
  ]);
  const statuses = ['Open', 'Assigned', 'In Progress', 'Resolved', 'Closed'].map((status) => ({
    status,
    count: ticketStatusCounts.find((item) => item._id === status)?.count || 0
  }));
  const tickets = statuses.reduce((total, item) => total + item.count, 0);
  const ticketCountsByPeriod = new Map(ticketTrend.map((item) => [item._id, item.count]));
  const installationCountsByPeriod = new Map(installationTrend.map((item) => [item._id, item.count]));
  const trend = range.keys.map((period) => ({
    period,
    tickets: ticketCountsByPeriod.get(period) || 0,
    installations: installationCountsByPeriod.get(period) || 0
  }));
  res.json({
    period: { from, to, bucket: range.bucket },
    service: {
      tickets,
      open: statuses.filter((item) => ['Open', 'Assigned', 'In Progress'].includes(item.status)).reduce((total, item) => total + item.count, 0),
      resolved: statuses.find((item) => item.status === 'Resolved').count,
      byStatus: statuses
    },
    installation: {
      completed: installationCount,
      pending: pendingMachines,
      machinesCreated: createdMachines,
      progress: createdMachines ? Math.round((Math.max(0, createdMachines - pendingMachines) / createdMachines) * 100) : null,
      recent: recentInstallations.map((item) => ({
        id: item._id,
        machineCode: item.machine?.machineCode || '—',
        customerName: item.customerName,
        engineerName: item.engineerName || '—',
        installationDate: item.installationDate,
        siteAddress: item.siteAddress
      }))
    },
    trend,
    sales: { available: true, message: 'Quotations and order amounts are available in the Sales module.' },
    revenue: { available: true, endpoint: '/api/finance/summary', message: 'Admin financial reporting uses recorded invoices, collections and approved staff expenses.' }
  });
}));

router.get('/dashboard', authenticate, allowRoles('admin', 'service'), asyncHandler(async (_req, res) => {
  const now = new Date();
  const activityStart = new Date(now.getTime() - 42 * 24 * 60 * 60 * 1000);
  const istParts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).formatToParts(now);
  const istYear = Number(istParts.find((part) => part.type === 'year').value);
  const istMonth = Number(istParts.find((part) => part.type === 'month').value);
  const monthStart = new Date(Date.UTC(istYear,istMonth-1,1)-330*60*1000);
  const installationMonthKeys = Array.from({ length: 6 }, (_, index) =>
    new Date(Date.UTC(istYear, istMonth - 6 + index, 1)).toISOString().slice(0, 7)
  );
  const installationStart = new Date(Date.UTC(istYear, istMonth - 6, 1) - 330 * 60 * 1000);
  const [machines, installed, registered, openTickets, resolvedThisMonth, recentTickets, activity, issueCounts, installationCounts, unassignedTickets, activeTickets] = await Promise.all([
    Machine.countDocuments(), Machine.countDocuments({ status: 'installed' }), Machine.countDocuments({ status: 'registered' }),
    Ticket.countDocuments({ status: { $in: ['Open', 'Assigned', 'In Progress'] } }),
    Ticket.countDocuments({ status: 'Resolved', updatedAt: { $gte: monthStart } }),
    Ticket.find().populate('machine', 'machineCode productType serialNumber').populate('customer', 'name').sort({ createdAt: -1 }).limit(5).lean(),
    Ticket.aggregate([
      { $match: { createdAt: { $gte: activityStart } } },
      { $group: { _id: { $floor: { $divide: [{ $subtract: ['$createdAt', activityStart] }, 7 * 24 * 60 * 60 * 1000] } }, count: { $sum: 1 } } }
    ]),
    Ticket.aggregate([{ $group: { _id: '$issueCategory', count: { $sum: 1 } } }]),
    Installation.aggregate([
      { $match: { installationDate: { $gte: installationStart } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$installationDate', timezone: 'Asia/Kolkata' } }, count: { $sum: 1 } } }
    ]),
    Ticket.countDocuments({ status: { $in:['Open','Assigned','In Progress'] }, assignedEngineer:null, assignedTo:null }),
    Ticket.find({status:{$in:['Open','Assigned','In Progress']}}).populate('machine','machineCode productType serialNumber').populate('customer','name').sort({createdAt:1}).limit(5).lean()
  ]);
  const weeklyActivity = Array.from({ length: 6 }, (_, index) => {
    const startDate = new Date(activityStart.getTime() + index * 7 * 24 * 60 * 60 * 1000);
    return { startDate, count: activity.find((week) => week._id === index)?.count || 0 };
  });
  const issueCategories = ['Error code', 'Not starting', 'Noise', 'Performance', 'Other'].map((category) => ({
    category,
    count: issueCounts.find((item) => item._id === category)?.count || 0
  }));
  const installationsByMonth = installationMonthKeys.map((month) => ({
    month,
    count: installationCounts.find((item) => item._id === month)?.count || 0
  }));
  await Promise.all([attachTicketCustomers(recentTickets),attachTicketCustomers(activeTickets)]);
  res.json({ stats: { machines, installed, registered, openTickets, resolvedThisMonth, unassignedTickets }, recentTickets, activeTickets, ticketActivity: weeklyActivity, issueCategories, installationsByMonth });
}));

router.get('/export/installations', authenticate, allowRoles('admin', 'service'), asyncHandler(async (req, res) => {
  if (req.query.installationId && req.user.role !== 'admin') return res.status(403).json({ message: 'Only admins can download an individual installation report.' });
  const filter = selectedFilter(await installationFilter(req.query), req.query);
  if (req.query.installationId && !await Installation.exists(filter)) return res.status(404).json({ message: 'Installation not found.' });
  await exportReportWorkbook(req, res, 'installations', filter);
}));

router.get('/export/:type', authenticate, allowRoles('admin', 'service'), asyncHandler(async (req, res) => {
  const type = req.params.type;
  const search = String(req.query.search || '').trim();
  const expression = search ? new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  let exportFilter = {};
  let ExportModel;
  if (type === 'installations') {
    ExportModel = Installation;
    if (expression) {
      const matchingMachines = await Machine.distinct('_id', { machineCode: expression });
      exportFilter = { $or: [{ customerName: expression }, { serialNumber: expression }, { engineerName: expression }, { machine: { $in: matchingMachines } }] };
    }
  } else if (type === 'customers') {
    ExportModel = Customer;
    if (expression) {
      const matchingMachines = await Machine.distinct('_id', { machineCode: expression });
      exportFilter.$or = [{ name: expression }, { mobile: expression }, { serialNumber: expression }, { machine: { $in: matchingMachines } }];
    }
  } else if (type === 'tickets') {
    ExportModel = Ticket;
    if (req.query.status) exportFilter.status = String(req.query.status);
    if (expression) {
      const related = await relatedSearchIds(expression);
      exportFilter.$or = [{ ticketNumber: expression }, { description: expression }, { machine: { $in: related.machines } }, { customer: { $in: related.customers } }];
    }
  } else if (type === 'machine-master') {
    ExportModel = Machine;
    if (req.query.status) exportFilter.status = String(req.query.status);
    if (expression) exportFilter.$or = [{ machineCode: expression }, { productType: expression }, { model: expression }, { serialNumber: expression }];
  } else return res.status(404).json({ message: 'This export is not available.' });
  if (type === 'installations' && req.query.installationId !== undefined) {
    if (req.user.role !== 'admin') return res.status(403).json({ message: 'Only admins can download an individual installation report.' });
    if (typeof req.query.installationId !== 'string' || !/^[a-f0-9]{24}$/i.test(req.query.installationId)) return res.status(422).json({ message: 'Choose a valid installation.' });
    exportFilter._id = req.query.installationId;
  }
  if (await ExportModel.countDocuments(exportFilter) > 5000) {
    return res.status(413).json({ message: 'This export exceeds the 5,000-row synchronous limit. Narrow the filters and try again.' });
  }
  const workbook = new ExcelJS.Workbook();
  workbook.creator = config.companyName;
  const sheet = workbook.addWorksheet(type === 'machine-master' ? 'Machine Master' : `${type.charAt(0).toUpperCase()}${type.slice(1)}`);
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  let rows;
  if (type === 'installations') {
    sheet.columns = [{ header: 'Installed', key: 'date', width: 22 }, { header: 'Machine code', key: 'machine', width: 18 }, { header: 'Serial number', key: 'serial', width: 22 }, { header: 'Customer', key: 'customer', width: 24 }, { header: 'Mobile', key: 'mobile', width: 18 }, { header: 'Engineer', key: 'engineer', width: 22 }, { header: 'Site address', key: 'address', width: 38 }, { header: 'Report', key: 'report', width: 70 }, { header: 'Submitted (IST)', key: 'submitted', width: 24 }, { header: 'Latitude', key: 'latitude', width: 16 }, { header: 'Longitude', key: 'longitude', width: 16 }, { header: 'Selfie', key: 'selfie', width: 55 }];
    const query = Installation.find(exportFilter).populate('machine', 'machineCode').sort({ createdAt: -1 }).limit(5000);
    if (req.user.role === 'admin') query.select('+commissioningCertificate');
    rows = await query.lean();
    if (req.query.installationId && !rows.length) return res.status(404).json({ message: 'Installation not found.' });
    if (req.user.role === 'admin') addCommissioningSheet(workbook, rows);
    rows.forEach((row) => sheet.addRow({ date: formatIST(row.installationDate), machine: row.machine?.machineCode, serial: row.serialNumber, customer: row.customerName, mobile: row.customerMobile, engineer: row.engineerName, address: row.siteAddress, report: row.serviceReport?.reportText, submitted: row.serviceReport?.submittedAt ? formatIST(row.serviceReport.submittedAt) : '', latitude: row.location?.latitude, longitude: row.location?.longitude, selfie: row.serviceReport?.attendancePhoto?.url }));
  } else if (type === 'customers') {
    sheet.columns = [{ header: 'Name', key: 'name', width: 24 }, { header: 'Mobile', key: 'mobile', width: 18 }, { header: 'Email', key: 'email', width: 28 }, { header: 'Machine code', key: 'machine', width: 18 }, { header: 'Serial number', key: 'serial', width: 22 }, { header: 'Registered', key: 'date', width: 22 }];
    rows = await Customer.find(exportFilter).populate('machine', 'machineCode').sort({ createdAt: -1 }).lean();
    rows.forEach((row) => sheet.addRow({ name: row.name, mobile: row.mobile, email: row.email, machine: row.machine?.machineCode, serial: row.serialNumber, date: formatIST(row.createdAt) }));
  } else if (type === 'tickets') {
    sheet.columns = [{ header: 'Reported date', key: 'reportedDate', width: 18 }, { header: 'Reported time (IST)', key: 'reportedTime', width: 20 }, { header: 'Product', key: 'product', width: 24 }, { header: 'Product / serial no.', key: 'serial', width: 26 }, { header: 'Model', key: 'model', width: 24 }, { header: 'Ticket', key: 'ticket', width: 22 }, { header: 'Machine code', key: 'machine', width: 18 }, { header: 'Customer', key: 'customer', width: 24 }, { header: 'Nature of issue', key: 'category', width: 20 }, { header: 'Priority', key: 'priority', width: 14 }, { header: 'Status', key: 'status', width: 18 }, { header: 'Created', key: 'date', width: 22 }, { header: 'Description', key: 'description', width: 50 }];
    rows = await Ticket.find(exportFilter).populate('machine', 'machineCode productType model serialNumber installationDate manufacturingDate coverageStatus').populate('customer', 'name').sort({ createdAt: -1 }).lean();
    await attachTicketCustomers(rows);
    rows.forEach((row) => sheet.addRow({ reportedDate: new Date(row.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }), reportedTime: new Date(row.createdAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }), product: ticketProductText(row, 'productName'), serial: ticketProductText(row, 'productNumber'), model: ticketProductText(row, 'model'), ticket: row.ticketNumber, machine: row.machine?.machineCode, customer: row.customer?.name, category: row.issueCategory, priority: row.priority, status: row.status, date: formatIST(row.createdAt), description: row.description }));
  } else if (type === 'machine-master') {
    sheet.columns = [{ header: 'Machine code', key: 'machine', width: 18 }, { header: 'Status', key: 'status', width: 16 }, { header: 'Product', key: 'product', width: 22 }, { header: 'Model', key: 'model', width: 20 }, { header: 'Serial number', key: 'serial', width: 22 }, { header: 'Customer', key: 'customer', width: 24 }, { header: 'Ticket count', key: 'tickets', width: 16 }];
    rows = await Machine.find(exportFilter).sort({ createdAt: -1 }).lean();
    const machineIds = rows.map((machine) => machine._id);
    const [customers, ticketCounts] = await Promise.all([
      Customer.find({ machine: { $in: machineIds } }).select('machine name').lean(),
      Ticket.aggregate([
        { $match: { machine: { $in: machineIds } } },
        { $group: { _id: '$machine', count: { $sum: 1 } } }
      ])
    ]);
    const customerNames = new Map(customers.map((customer) => [String(customer.machine), customer.name]));
    const ticketCountsByMachine = new Map(ticketCounts.map((item) => [String(item._id), item.count]));
    rows.forEach((machine) => sheet.addRow({
      machine: machine.machineCode,
      status: machine.status,
      product: machine.productType,
      model: machine.model,
      serial: machine.serialNumber,
      customer: customerNames.get(String(machine._id)) || '',
      tickets: ticketCountsByMachine.get(String(machine._id)) || 0
    }));
  }
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF145C4A' } };
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${type}-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}));

router.get('/qr/:machineCode.png', asyncHandler(async (req, res) => {
  const machine = await Machine.findOne({ machineCode: req.params.machineCode.toUpperCase() }).select('qrUrl');
  if (!machine) return res.status(404).json({ message: 'Machine not found.' });
  res.type('png');
  return QRCode.toFileStream(res, companyQrUrl(), { width: 512, margin: 2, errorCorrectionLevel: 'H' });
}));

async function getMachineQrSelection(req, res) {
  const machineIds = typeof req.query.ids === 'string' ? req.query.ids.split(',').filter(Boolean) : [];
  if (!machineIds.length || machineIds.length > 500 || machineIds.some((id) => !/^[a-f\d]{24}$/i.test(id))) {
    res.status(422).json({ message: 'Select between 1 and 500 valid machine records for download.' });
    return null;
  }
  const machines = await Machine.find({ _id: { $in: machineIds }, ...(req.user.role === 'sales' ? { salesperson: req.user.id } : {}) }).select('machineCode qrUrl productType model').lean();
  if (machines.length !== machineIds.length) {
    res.status(404).json({ message: 'One or more selected machines were not found.' });
    return null;
  }
  const byId = new Map(machines.map((machine) => [String(machine._id), machine]));
  return machineIds.map((id) => byId.get(id));
}

router.get('/machines/qr.zip', authenticate, allowRoles('admin', 'sales'), asyncHandler(async (req, res, next) => {
  const machines = await getMachineQrSelection(req, res);
  if (!machines) return;
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="machine-qr-codes.zip"');
  const archive = archiver('zip', { zlib: { level: 6 } });
  archive.on('error', next);
  archive.pipe(res);
  for (const machine of machines) {
    const png = await QRCode.toBuffer(companyQrUrl(), { width: 512, margin: 2, errorCorrectionLevel: 'H' });
    archive.append(png, { name: `${machine.machineCode}.png` });
  }
  await archive.finalize();
}));

router.get('/machines/qr.pdf', authenticate, allowRoles('admin', 'sales'), asyncHandler(async (req, res) => {
  const machines = await getMachineQrSelection(req, res);
  if (!machines) return;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="machine-qr-sticker-sheet.pdf"');
  const doc = new PDFDocument({ size: 'A4', margin: 30, autoFirstPage: true });
  doc.on('error', (error) => {
    if (!res.headersSent) res.status(500).json({ message: 'Could not generate the QR sticker sheet.' });
    else res.destroy(error);
  });
  doc.pipe(res);
  const pageWidth = doc.page.width;
  const margin = 30;
  const columns = 4;
  const rows = 5;
  const gapX = 8;
  const gapY = 8;
  const headerHeight = 48;
  const cardWidth = (pageWidth - margin * 2 - gapX * (columns - 1)) / columns;
  const cardHeight = (doc.page.height - margin * 2 - headerHeight - gapY * (rows - 1)) / rows;
  const qrSize = Math.min(cardWidth - 18, cardHeight - 48);
  function drawHeader(pageNumber) {
    doc.image(fileURLToPath(new URL('../../client/public/ve-r-mobility.jpg', import.meta.url)), margin, margin, { fit: [136, 28], align: 'left' });
    doc.fillColor('#5c6b63').font('Helvetica').fontSize(8).text('Scan for installation and service support', margin, margin + 30);
    doc.fillColor('#87938d').fontSize(8).text(`QR STICKER SHEET  ·  ${pageNumber}`, pageWidth - 150, margin + 4, { width: 120, align: 'right' });
    doc.moveTo(margin, margin + headerHeight - 5).lineTo(pageWidth - margin, margin + headerHeight - 5).strokeColor('#dce6df').stroke();
  }
  drawHeader(1);
  for (const [index, machine] of machines.entries()) {
    const indexOnPage = index % (columns * rows);
    if (index > 0 && indexOnPage === 0) {
      doc.addPage();
      drawHeader(Math.floor(index / (columns * rows)) + 1);
    }
    const row = Math.floor(indexOnPage / columns);
    const column = indexOnPage % columns;
    const x = margin + column * (cardWidth + gapX);
    const y = margin + headerHeight + row * (cardHeight + gapY);
    const png = await QRCode.toBuffer(companyQrUrl(), { width: 256, margin: 1, errorCorrectionLevel: 'H' });
    doc.roundedRect(x, y, cardWidth, cardHeight, 5).lineWidth(0.7).strokeColor('#cbd8cf').stroke();
    doc.image(png, x + (cardWidth - qrSize) / 2, y + 8, { width: qrSize, height: qrSize });
    doc.fillColor('#1d302a').font('Helvetica-Bold').fontSize(9).text(machine.machineCode, x + 4, y + qrSize + 13, { width: cardWidth - 8, align: 'center' });
    doc.fillColor('#718077').font('Helvetica').fontSize(6.5).text('SCAN FOR INSTALLATION & SERVICE', x + 4, y + qrSize + 28, { width: cardWidth - 8, align: 'center' });
  }
  doc.end();
}));

router.get('/meta', (_req, res) => res.json({
  company: config.companyName,
  customerRegistrationOtp: false,
  issueCategories: ['Error code', 'Not starting', 'Noise', 'Performance', 'Other'],
  installationChecklist: checklistDefaults
}));

export default router;
