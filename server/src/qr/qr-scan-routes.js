import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { QrCode } from './qr-model.js';
import { Customer, Machine, Installation, OtpChallenge } from '../models.js';
import { SalesCustomer } from '../sales-models.js';
import { config } from '../config.js';
import { createOtpChallenge, verifyOtpChallenge } from '../services.js';
import { authenticate, asyncHandler } from '../middleware.js';
import { parse } from './qr-validation.js';
import { phoneKey, phoneHash, scanError, customerDetails } from './scan-service.js';
const input = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,80}$/), mobile: z.string().trim().regex(/^\+?[\d -]{10,16}$/), legacy: z.boolean().default(false) });
async function binding(data) {
  if (data.legacy) {
    const machine = await Machine.findOne({ machineCode: data.code });
    if (!machine || !['installed','registered'].includes(machine.status)) return null;
    const owner = machine.status === 'registered' ? await Customer.findOne({ machine: machine._id, deletedAt: null }) : await Installation.findOne({ machine: machine._id });
    const mobile = machine.status === 'registered' ? owner?.mobile : owner?.customerMobile;
    if (!mobile || phoneKey(mobile) !== phoneKey(data.mobile)) return null;
    return { purpose: `scan:legacy:${machine.id}:${owner.id}`, payload: { role: machine.status === 'registered' ? 'machine-customer' : 'machine-enrollment', machine: machine.id, ...(machine.status === 'registered' ? { customerId: owner.id } : {}), phoneHash: phoneHash(mobile), identityVerified: 'otp' } };
  }
  const qr = await QrCode.findOne({ code: data.code, status: 'assigned' }); if (!qr) return null;
  const owner = await (qr.customerType === 'crm' ? SalesCustomer : Customer).findOne({ _id: qr.customerId, deletedAt: null });
  if (!owner || phoneKey(owner.mobile) !== phoneKey(data.mobile)) return null;
  return { purpose: `scan:qr:${qr.code}:${owner.id}:${qr.version}`, payload: { role: 'qr-customer', code: qr.code, customerId: owner.id, customerType: qr.customerType, assignmentVersion: qr.version, phoneHash: phoneHash(owner.mobile), identityVerified: 'otp' } };
}
export function createScanRouter({ createChallenge = createOtpChallenge, verifyChallenge = verifyOtpChallenge } = {}) {
  const router = Router();
  const sendLimit = rateLimit({ windowMs: 15 * 60000, limit: 5, message: { message: 'Too many verification-code requests. Please wait and try again.' }, standardHeaders: true, legacyHeaders: false });
  const verifyLimit = rateLimit({ windowMs: 15 * 60000, limit: 15, message: { message: 'Too many verification attempts. Please wait and try again.' }, standardHeaders: true, legacyHeaders: false });
  router.post('/otp', sendLimit, asyncHandler(async(req,res) => {
    const data = parse(input, req.body); const match = await binding(data); let development;
    if (match) {
      const cooldown = await OtpChallenge.exists({ mobile: phoneKey(data.mobile), purpose: match.purpose, expiresAt: { $gt: new Date(Date.now() + 4 * 60000) } });
      if (!cooldown) development = await createChallenge(phoneKey(data.mobile), match.purpose);
    }
    res.json({ message: 'If these details match the installation, a verification code has been sent.', ...(process.env.NODE_ENV !== 'production' ? development : {}) });
  }));
  router.post('/verify', verifyLimit, asyncHandler(async(req,res) => {
    const data = parse(input.extend({ otp: z.string().regex(/^\d{6}$/) }), req.body); const match = await binding(data);
    if (!match || !await verifyChallenge(phoneKey(data.mobile), match.purpose, data.otp)) throw scanError('The verification code is invalid, expired or does not match this QR.');
    res.json({ token: jwt.sign(match.payload, config.jwtSecret, { expiresIn: '30m' }), role: match.payload.role });
  }));
  router.get('/:code/me', authenticate, asyncHandler(async(req,res) => {
    const p = req.user;
    if (p.role !== 'qr-customer' || p.identityVerified !== 'otp' || p.code !== String(req.params.code).toUpperCase()) throw scanError('This customer session cannot access another QR.', 403);
    const qr = await QrCode.findOne({ code: p.code, status: 'assigned', version: p.assignmentVersion, customerId: p.customerId, customerType: p.customerType });
    if (!qr) throw scanError('This QR assignment changed. Verify again.', 403);
    const owner = await (p.customerType === 'crm' ? SalesCustomer : Customer).findOne({ _id: p.customerId, deletedAt: null });
    if (!owner || p.phoneHash !== phoneHash(owner.mobile)) throw scanError('Customer verification no longer matches.', 403);
    res.set('Cache-Control','private, no-store'); res.json({ code: qr.code, status: qr.status, ...(await customerDetails(p.customerType, p.customerId, false)) });
  }));
  return router;
}
export default createScanRouter();
