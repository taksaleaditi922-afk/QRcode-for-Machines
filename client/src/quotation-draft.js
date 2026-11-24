import estimateTemplate from '../../shared/quotation-template.json' with {type:'json'};
export const quotationDefaultTerms = estimateTemplate.terms;
export function quotationDefaultExpiry(now=Date.now()){const date=new Date(quotationToday(now)+'T12:00:00Z');const day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+estimateTemplate.validityMonths);const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();date.setUTCDate(Math.min(day,last));return date.toISOString().slice(0,10);}
export const quotationToday = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 10);

export function quotationPayload(draft, customer, now = Date.now()) {
  if (!customer) throw new Error('Choose an existing customer before saving.');
  if (!Array.isArray(draft.items) || !draft.items.length) throw new Error('Add at least one product before saving the quotation.');
  const date = draft.validUntil;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new Error('Choose a valid quotation expiry date.');
  if (date < quotationToday(now)) throw new Error('The quotation expiry date has passed. Choose today or a later date.');
  for (const item of draft.items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100) throw new Error(`Enter a whole-number quantity from 1 to 100 for ${item.name || 'each product'}.`);
    if (!Number.isFinite(item.discount) || item.discount < 0 || item.discount > 100) throw new Error('Discount must be between 0 and 100%.');
  }
  return { ...draft, customer: customer._id, customerType: customer.recordType || draft.customerType || 'crm', terms: draft.terms || '', validUntil: new Date(`${date}T23:59:59+05:30`).toISOString() };
}
