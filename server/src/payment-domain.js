import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
export const fail = (message, status = 422) => Object.assign(new Error(message), { status });
export const id = z.string().regex(/^[a-f\d]{24}$/i);
export const amount = z.number().positive().max(100000000).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001, 'Use at most two decimal places.').transform(n => Math.round(n * 100));
export const saleInput = z.object({ requestId: z.string().uuid(), salespersonId: id.optional(), customerId: id, customerType: z.enum(['crm', 'registered']).default('crm'), productId: id.optional(), product: z.string().trim().min(1).max(500).optional(), totalAmount: amount }).refine(value => value.productId || value.product, 'Select a product.');
export const paymentInput = z.object({ requestId: z.string().uuid(), amount, method: z.enum(['cash', 'UPI', 'other', 'bank transfer', 'cheque', 'online']), reference: z.string().trim().max(200).default(''), proofUrl: z.string().regex(/^\/uploads\/[a-f\d]{32}\.(jpg|png|webp)$/i).optional() }).refine(v => v.method !== 'UPI' || v.reference.length > 0, 'A payment reference / UTR number is required for UPI.').refine(v => v.method !== 'UPI' || Boolean(v.proofUrl), 'Upload the UPI payment proof image.');
export const refundInput = z.object({ requestId: z.string().uuid(), amount, reason: z.string().trim().min(3).max(500) });
export function parse(schema, value) { const result = schema.safeParse(value); if (!result.success) throw fail(result.error.issues[0].message); return result.data; }
export function dateFilter(query, field = 'paidAt') {
  const filter = {};
  for (const key of ['from', 'to']) if (query[key] !== undefined) {
    if (typeof query[key] !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(query[key]) || !Number.isFinite(Date.parse(query[key])) || new Date(query[key]).toISOString().slice(0, 10) !== query[key]) throw fail('Use valid YYYY-MM-DD dates.');
    filter[key === 'from' ? '$gte' : '$lt'] = new Date(`${query[key]}T00:00:00+05:30`);
    if (key === 'to') filter.$lt = new Date(filter.$lt.getTime() + 86400000);
  }
  if (filter.$gte && filter.$lt && filter.$gte >= filter.$lt) throw fail('From date must be before the end date.');
  return Object.keys(filter).length ? { [field]: filter } : {};
}
export function signatureValid(raw, signature, secret) {
  if (!secret || !Buffer.isBuffer(raw) || !/^[a-f\d]{64}$/i.test(signature || '')) return false;
  return timingSafeEqual(Buffer.from(signature, 'hex'), createHmac('sha256', secret).update(raw).digest());
}
export const paymentStatus = (total, net) => net <= 0 ? 'pending' : net >= total ? 'paid' : 'partial';
