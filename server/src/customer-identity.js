import { createHash } from 'node:crypto';

export const normalizePhone = value => { const digits = String(value || '').replace(/\D/g, ''); return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits; };
export const customerPhones = customer => [...new Set([customer.mobile, customer.ownerMobile, customer.managerMobile, customer.userMobile, ...(customer.contacts || []).map(contact => contact.mobile)].map(normalizePhone).filter(Boolean))];
export const matchesPhone = (customer, value) => customerPhones(customer).includes(normalizePhone(value));
export const matchesPhoneHash = (customer, hash) => customerPhones(customer).some(phone => createHash('sha256').update(phone).digest('hex') === hash);
const textKey = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function duplicateFields(candidate, existing) {
  const fields = [];
  for (const [key, label] of [['name', 'Company name'], ['ownerName', 'Owner name'], ['pinCode', 'PIN code']]) {
    const value = textKey(candidate[key]);
    if (value && value === textKey(existing[key])) fields.push(label);
  }
  if (customerPhones(candidate).some(phone => customerPhones(existing).includes(phone))) fields.push('Contact number');
  return fields;
}
export function duplicateMatches(candidate, records, excludeId) {
  return records.filter(record => excludeId == null || String(record._id) !== String(excludeId)).map(record => ({ _id: record._id, recordType: record.recordType || (record.machine ? 'registered' : 'crm'), name: record.name, mobile: record.mobile, ownerName: record.ownerName, pinCode: record.pinCode, fields: duplicateFields(candidate, record) })).filter(record => record.fields.length >= 2);
}
