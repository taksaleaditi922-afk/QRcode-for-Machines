import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import { config } from './config.js';
const raw = process.env.SALES_PII_KEY;
if (process.env.NODE_ENV === 'production' && (!raw || !/^[a-f\d]{64}$/i.test(raw))) throw new Error('SALES_PII_KEY must be a 32-byte hex encryption key in production.');
const key = raw && /^[a-f\d]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : createHash('sha256').update(config.jwtSecret + ':sales-pii').digest();
export function encrypt(value) {
  if (value == null) return value;
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return ['enc1', iv.toString('hex'), cipher.getAuthTag().toString('hex'), data.toString('base64')].join(':');
}
export function decrypt(value) {
  if (value == null || !String(value).startsWith('enc1:')) return value;
  const [, iv, tag, data] = value.split(':'); const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex')); decipher.setAuthTag(Buffer.from(tag, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
export const privateText = { type: String, set: encrypt, get: decrypt };
export const privateJson = { type: String, set: v => v == null ? v : encrypt(JSON.stringify(v)), get: v => v == null ? v : JSON.parse(decrypt(v)) };
