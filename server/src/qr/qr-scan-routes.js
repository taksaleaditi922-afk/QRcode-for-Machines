import { matchesPhone, matchesPhoneHash } from '../customer-identity.js';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { QrCode } from './qr-model.js';
import { Customer, Machine, Installation, OtpChallenge } from '../models.js';
import { SalesCustomer } from '../sales-models.js';
import { config } from '../config.js';
import { createOtpChallenge, createDevelopmentChallenge, verifyOtpChallenge, otpDeliveryConfigured } from '../services.js';
import { authenticate, asyncHandler } from '../middleware.js';
import { parse } from './qr-validation.js';
import { phoneKey, phoneHash, scanError, customerDetails, customerPhoneHashValid } from './scan-service.js';
const input = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,80}$/), mobile: z.string().trim().regex(/^\+?[\d -]{10,16}$/), legacy: z.boolean().default(false) });
const developmentPurpose = data => `scan:ui-test:${data.legacy ? 'machine' : 'qr'}:${data.code}:${phoneKey(data.mobile)}`;
async function binding(data) {
  if (data.legacy) {
    const machine = await Machine.findOne({ machineCode: data.code });
    if (!machine || !['installed','registered'].includes(machine.status)) return null;
    const owner = machine.status === 'registered' ? await Customer.findOne({ machine: machine._id, deletedAt: null }) : await Installation.findOne({ machine: machine._id });
    if (!owner) return null;
    const mobile = machine.status === 'registered' ? owner?.mobile : owner?.customerMobile;
    const linked = machine.salesCustomer ? await SalesCustomer.findOne({_id:machine.salesCustomer,deletedAt:null}) : null;
    if (machine.salesCustomer ? !linked || !matchesPhone(linked,data.mobile) : !mobile || (machine.status === 'registered' ? !matchesPhone(owner, data.mobile) : !matchesPhone({ mobile, ownerMobile: owner.serviceReport?.ownerMobile, managerMobile: owner.serviceReport?.managerMobile }, data.mobile))) return null;
    return { purpose: `scan:legacy:${machine.id}:${owner.id}`, payload: { role: machine.status === 'registered' ? 'machine-customer' : 'machine-enrollment', machine: machine.id, ...(machine.status === 'registered' ? { customerId: owner.id } : {}), phoneHash: phoneHash(data.mobile), identityVerified: 'otp' } };
  }
  const qr = await QrCode.findOne({ code: data.code, status: 'assigned' }); if (!qr) return null;
  const owner = await (qr.customerType === 'crm' ? SalesCustomer : Customer).findOne({ _id: qr.customerId, deletedAt: null });
  if (!owner || !await customerPhoneHashValid(owner, qr.customerType, phoneHash(data.mobile))) return null;
  return { purpose: `scan:qr:${qr.code}:${owner.id}:${qr.version}`, payload: { role: 'qr-customer', code: qr.code, customerId: owner.id, customerType: qr.customerType, assignmentVersion: qr.version, phoneHash: phoneHash(data.mobile), identityVerified: 'otp' } };
}
export function createScanRouter({ createChallenge = createOtpChallenge, verifyChallenge = verifyOtpChallenge, deliveryConfigured = otpDeliveryConfigured, createPreviewChallenge = createDevelopmentChallenge } = {}) {
  const router = Router();
  const sendLimit = rateLimit({ windowMs: 15 * 60000, limit: 5, message: { message: 'Too many verification-code requests. Please wait and try again.' }, standardHeaders: true, legacyHeaders: false });
  const verifyLimit = rateLimit({ windowMs: 15 * 60000, limit: 15, message: { message: 'Too many verification attempts. Please wait and try again.' }, standardHeaders: true, legacyHeaders: false });
  router.post('/access', verifyLimit, asyncHandler(async (req, res) => {
    const data = parse(input, req.body);
    const match = await binding(data);
    if (!match) throw scanError('This number is not linked to this product. Enter the saved owner, manager or contact number.', 403);
    const payload = { ...match.payload, identityVerified: 'phone-match' };
    res.set('Cache-Control', 'no-store').json({ token: jwt.sign(payload, config.jwtSecret, { expiresIn: '30m' }), role: payload.role });
  }));
  router.post('/otp', sendLimit, asyncHandler(async(req,res) => {
    const smsReady = deliveryConfigured();
    if (!smsReady && process.env.NODE_ENV === 'production') return res.status(503).json({ message: 'SMS verification is not configured. Please contact the administrator.' });
    const data = parse(input, req.body); const match = await binding(data); let development;
    if (!match && !smsReady && process.env.NODE_ENV !== 'production') {
      const preview = await createPreviewChallenge(phoneKey(data.mobile), developmentPurpose(data));
      return res.set('Cache-Control', 'no-store').json({ delivery: 'development', previewOnly: true, ...preview, message: 'Local UI testing only. This product is not linked to the entered phone number, so this code will not open customer records. No SMS is sent.' });
    }
    if (match) {
      const cooldown = await OtpChallenge.exists({ mobile: phoneKey(data.mobile), purpose: match.purpose, expiresAt: { $gt: new Date(Date.now() + 4 * 60000) } });
      // Local codes cannot be retrieved from their stored hash. Issue a fresh one on
      // development resends rather than hiding it behind the SMS cooldown.
      if (!cooldown || !smsReady && process.env.NODE_ENV !== 'production') development = await createChallenge(phoneKey(data.mobile), match.purpose);
    }
    res.set('Cache-Control', 'no-store');
    res.json({ message: smsReady ? 'If these details match, a verification code has been sent to the registered phone.' : development?.developmentCode ? 'SMS is not configured. Use this development-only code to verify locally. Requesting another code replaces the previous one.' : 'No development code was generated. Check that this phone number matches the active customer or installation linked to this product.', delivery: smsReady ? 'sms' : 'development', ...(process.env.NODE_ENV !== 'production' ? development : {}) });
  }));
  router.post('/verify', verifyLimit, asyncHandler(async(req,res) => {
    const data = parse(input.extend({ otp: z.string().regex(/^\d{6}$/) }), req.body); const match = await binding(data);
    if (!match && process.env.NODE_ENV !== 'production' && !deliveryConfigured()) {
      if (!await verifyOtpChallenge(phoneKey(data.mobile), developmentPurpose(data), data.otp)) throw scanError('The development test code is invalid or expired. Request a new code.');
      return res.json({ previewOnly: true, message: 'Development test code accepted. Link this product to the customer before opening real customer records.' });
    }
    if (!match || !await verifyChallenge(phoneKey(data.mobile), match.purpose, data.otp)) throw scanError('The verification code is invalid, expired or does not match this QR.');
    res.json({ token: jwt.sign(match.payload, config.jwtSecret, { expiresIn: '30m' }), role: match.payload.role });
  }));
  router.get('/:code/me', authenticate, asyncHandler(async(req,res) => {
    const p = req.user;
    if (p.role !== 'qr-customer' || !['otp', 'phone-match'].includes(p.identityVerified) || p.code !== String(req.params.code).toUpperCase()) throw scanError('This customer session cannot access another QR.', 403);
    const qr = await QrCode.findOne({ code: p.code, status: 'assigned', version: p.assignmentVersion, customerId: p.customerId, customerType: p.customerType });
    if (!qr) throw scanError('This QR assignment changed. Verify again.', 403);
    const owner = await (p.customerType === 'crm' ? SalesCustomer : Customer).findOne({ _id: p.customerId, deletedAt: null });
    if (!owner || !await customerPhoneHashValid(owner, p.customerType, p.phoneHash)) throw scanError('Customer verification no longer matches.', 403);
    res.set('Cache-Control','private, no-store'); res.json({ code: qr.code, status: qr.status, ...(await customerDetails(p.customerType, p.customerId, false)) });
  }));
  return router;
}
export default createScanRouter();
