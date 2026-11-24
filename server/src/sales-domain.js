export const transitions = { Draft: ['Sent', 'Rejected'], Sent: ['Accepted', 'Rejected', 'Expired'], Accepted: ['Converted to Order', 'Rejected'], Rejected: [], Expired: [], 'Converted to Order': [] };
export function quotationApprovalStatus(quote) {
  if (quote.status === 'Rejected') return 'rejected';
  if (quote.status === 'Expired') return 'expired';
  if (quote.approvedBy) return 'approved';
  return quote.approvalRequired ? 'pending' : 'not-required';
}
export function calculate(items) {
  if (!Array.isArray(items) || !items.length || items.length > 100) throw new Error('Add between 1 and 100 line items.');
  const lines = items.map((item) => {
    const { quantity, unitPrice, tax, discount } = item;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100 || ![unitPrice, tax, discount].every(Number.isFinite) || unitPrice < 0 || tax < 0 || tax > 100 || discount < 0 || discount > 100) throw new Error('Invalid quantity, price, tax or discount.');
    const subtotal = Math.round(quantity * unitPrice * 100);
    const discountAmount = Math.round(subtotal * discount / 100);
    const taxAmount = Math.round((subtotal - discountAmount) * tax / 100);
    return { ...item, subtotal, discountAmount, taxAmount, total: subtotal - discountAmount + taxAmount };
  });
  return { items: lines, subtotal: lines.reduce((n, i) => n + i.subtotal, 0), discount: lines.reduce((n, i) => n + i.discountAmount, 0), tax: lines.reduce((n, i) => n + i.taxAmount, 0), total: lines.reduce((n, i) => n + i.total, 0) };
}
