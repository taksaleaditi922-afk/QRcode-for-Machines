import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { body } from 'express-validator';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import { config } from './config.js';
import { Customer, Machine, Ticket, Installation } from './models.js';
import { SalesCustomer } from './sales-models.js';
import { authenticate, asyncHandler, validate } from './middleware.js';
import { createOtpChallenge, verifyOtpChallenge, otpDeliveryConfigured } from './services.js';
import { matchesPhone, matchesPhoneHash, normalizePhone } from './customer-identity.js';
import { phoneHash } from './qr/scan-service.js';

export const companyQrUrl = () => `${config.publicUrl.replace(/\/$/, '')}/start`;
export async function companyIdentities(hash) {
  const [crm, registered] = await Promise.all([SalesCustomer.find({ deletedAt: null }).select('name mobile ownerMobile managerMobile userName userMobile contacts address purchaseHistory'), Customer.find({ deletedAt: null }).select('name mobile ownerMobile managerMobile userName userMobile contacts address machine')]);
  const matches = [...crm.map(record => ({ type: 'crm', record })), ...registered.map(record => ({ type: 'registered', record }))].filter(({ record }) => matchesPhoneHash(record, hash));
  const linked = await Machine.find({_id:{$in:matches.filter(item=>item.type==='registered').map(item=>item.record.machine).filter(Boolean)}}).select('salesCustomer registeredCustomer').lean();
  return matches.filter(item=>{if(item.type==='crm')return true; const machine=linked.find(machine=>String(machine._id)===String(item.record.machine)); return !machine?.salesCustomer && (!machine?.registeredCustomer || String(machine.registeredCustomer)===String(item.record._id));});
}
export async function companySession(user, preferredMachine) {
  if (user.role !== 'company-customer' || !['otp', 'phone-match'].includes(user.identityVerified)) throw Object.assign(new Error('Verify your phone number.'), { status: 401 });
  const identities = await companyIdentities(user.phoneHash);
  if (!identities.length) throw Object.assign(new Error('This contact is no longer linked to an active customer.'), { status: 403 });
  const ids = identities.map(item => item.record._id);
  const candidates = await Machine.find({ status: { $in: ['installed', 'registered'] }, $or: [{ salesCustomer: { $in: ids } }, { registeredCustomer: { $in: ids } }, { _id: { $in: identities.map(item => item.record.machine).filter(Boolean) } }] }).select('productType serialNumber model modelNumber purchaseDate manufacturingDate installationDate invoiceNumber invoiceDate coverageStatus extendedWarranty status salesCustomer registeredCustomer').sort({ createdAt: 1 }).lean();
  const installations = await Installation.find({ machine: { $in: candidates.filter(item => !item.installationDate).map(item => item._id) } }).select('machine installationDate').lean();
  for (const machine of candidates) {
    machine.installationDate ||= installations.find(item => String(item.machine) === String(machine._id))?.installationDate;
  }
  const crmIds = new Set(identities.filter(item=>item.type==='crm').map(item=>String(item.record._id)));
  const registeredIds = new Set(identities.filter(item=>item.type==='registered').map(item=>String(item.record._id)));
  const products = candidates.filter(product=>product.salesCustomer ? crmIds.has(String(product.salesCustomer)) : !product.registeredCustomer || registeredIds.has(String(product.registeredCustomer)));
  const machine = preferredMachine ? products.find(product => String(product._id) === String(preferredMachine)) : products[0];
  if (preferredMachine && !machine) throw Object.assign(new Error('Choose a machine linked to your current contact number.'), { status: 403 });
  const identity = machine && identities.find(item => String(item.record._id) === String(machine.salesCustomer || machine.registeredCustomer) || String(item.record.machine) === String(machine._id));
  const scopedProducts = preferredMachine && identity ? products.filter(product=> identity.type === 'crm' ? String(product.salesCustomer) === String(identity.record._id) : String(product.registeredCustomer) === String(identity.record._id) || String(product._id) === String(identity.record.machine)) : products;
  return { products:scopedProducts, machine, customer: identity?.record, customerType: identity?.type, identities };
}
const router = Router();
router.get('/qr', asyncHandler(async (_req, res) => { const url = companyQrUrl(); res.json({ url, image: await QRCode.toDataURL(url, { width: 512, margin: 2, errorCorrectionLevel: 'H' }), companyName: config.companyName }); }));
const limit = rateLimit({ windowMs: 15 * 60000, limit: 12, standardHeaders: true, legacyHeaders: false });
const mobileRules = [body('mobile').isString().matches(/^\+?[\d -]{10,16}$/), validate];
router.post('/access', limit, mobileRules, asyncHandler(async (req, res) => {
  const mobile = normalizePhone(req.body.mobile);
  if (!/^\d{10,15}$/.test(mobile)) return res.status(422).json({ message: 'Enter a valid registered contact number.' });
  if (!(await companyIdentities(phoneHash(mobile))).length) return res.status(403).json({ message: 'This number is not linked to an active customer. Enter the saved owner, manager or contact number.' });
  const location = req.body.location;
  const scanLocation = location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude) && Math.abs(location.latitude) <= 90 && Math.abs(location.longitude) <= 180 ? { latitude: location.latitude, longitude: location.longitude, capturedAt: new Date() } : undefined;
  res.set('Cache-Control', 'no-store').json({ token: jwt.sign({ role: 'company-customer', identityVerified: 'phone-match', phoneHash: phoneHash(mobile), scanLocation }, config.jwtSecret, { expiresIn: '30m' }) });
}));
router.post('/otp', limit, mobileRules, asyncHandler(async (req, res) => {
  if (process.env.NODE_ENV === 'production' && !otpDeliveryConfigured()) return res.status(503).json({ message: 'Phone verification is not configured. Contact the administrator.' });
  const mobile = normalizePhone(req.body.mobile);
  // Do not reveal whether a phone is registered before verification.
  const development = await createOtpChallenge(mobile, 'company-access');
  res.set('Cache-Control', 'no-store').json({ message: 'Verify your phone to view linked machines.', ...(process.env.NODE_ENV !== 'production' ? development : {}) });
}));
router.post('/verify', limit, mobileRules, body('otp').isString().matches(/^\d{6}$/), validate, asyncHandler(async (req, res) => {
  const mobile = normalizePhone(req.body.mobile);
  if (!await verifyOtpChallenge(mobile, 'company-access', req.body.otp)) return res.status(401).json({ message: 'The verification code is invalid or expired.' });
  res.set('Cache-Control', 'no-store').json({ token: jwt.sign({ role: 'company-customer', identityVerified: 'otp', phoneHash: phoneHash(mobile), scanLocation: req.body.location && Number.isFinite(req.body.location.latitude) && Number.isFinite(req.body.location.longitude) && Math.abs(req.body.location.latitude) <= 90 && Math.abs(req.body.location.longitude) <= 180 ? { latitude: req.body.location.latitude, longitude: req.body.location.longitude, capturedAt: new Date() } : undefined }, config.jwtSecret, { expiresIn: '30m' }) });
}));
router.get('/account', authenticate, asyncHandler(async (req, res) => {
  const data = await companySession(req.user);
  const ids = data.products.map(item => item._id);
  const filter = { $or: [{ machine: { $in: ids } }, { 'affectedProducts.machine': { $in: ids } }] };
  const [tickets, active, resolved] = await Promise.all([
    Ticket.find(filter).select('ticketNumber issueCategory status assignedEngineer createdAt').populate('assignedEngineer', 'name').sort({ createdAt: -1 }).limit(30).lean(),
    Ticket.countDocuments({ ...filter, status: { $in: ['Open', 'Assigned', 'In Progress'] } }),
    Ticket.countDocuments({ ...filter, status: { $in: ['Resolved', 'Closed'] } })
  ]);
  res.set('Cache-Control', 'private, no-store').json({ customers: data.identities.map(item => ({ _id: item.record._id, name: item.record.name })), machines: data.products, tickets, ticketSummary: { active, resolved } });
}));

export default router;
