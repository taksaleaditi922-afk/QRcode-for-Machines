import { z } from 'zod';
const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid customer ID.');
export const codeSchema = z.string().trim().toUpperCase().regex(/^QR-[A-F\d]{24}$/, 'Enter a valid QR code.');
const gps = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000), capturedAt: z.string().datetime().refine(value => Date.parse(value) <= Date.now() + 300000 && Date.parse(value) >= Date.now() - 7 * 86400000, 'Capture a fresh GPS location (maximum offline age: 7 days).') });
export const batchSchema = z.object({ quantity: z.number().int().min(1).max(500) }).strict();
export const linkSchema = z.object({ requestId: z.string().uuid(), customerType: z.enum(['crm', 'registered']), customerId: id, gps });
export const adminChangeSchema = z.object({ version: z.number().int().min(0), reason: z.string().trim().min(3).max(1000), requestId: z.string().uuid() });
export const reassignSchema = adminChangeSchema.extend({ customerType: z.enum(['crm', 'registered']), customerId: id, gps });
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) throw Object.assign(new Error(result.error.issues[0].message), { status: 422 });
  return result.data;
}
