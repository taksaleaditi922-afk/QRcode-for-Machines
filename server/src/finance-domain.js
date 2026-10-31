export const financeError = (message, status = 422) => Object.assign(new Error(message), { status });
export const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export function validDate(value, label = 'Date') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw financeError(`${label} must be a valid YYYY-MM-DD date.`);
  return value;
}
export function paise(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 100000000 || Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) throw financeError('Enter a positive amount with at most two decimal places (maximum ₹10 crore).');
  return Math.round(value * 100);
}
export function advanceBalance(account, advance, today = todayIST()) {
  const linked = account.claims.filter(c => String(c.advance) === String(advance._id));
  const approved = linked.filter(c => c.status === 'Approved').reduce((n, c) => n + c.approvedAmount, 0);
  const returned = advance.returns.reduce((n, r) => n + r.amount, 0);
  const balance = advance.amount - approved - returned;
  const pending = linked.filter(c => c.status === 'Pending').length;
  return { ...advance, approved, returned, outstanding: Math.max(0, balance), excess: Math.max(0, -balance), pending, overdue: balance > 0 && advance.dueDate < today, status: balance > 0 ? (advance.dueDate < today ? 'Overdue' : 'Unsettled') : pending ? 'Pending vouchers' : 'Settled' };
}
export function financeSummary(account, from = '0000-01-01', to = '9999-12-31') {
  const inPeriod = date => date >= from && date <= to;
  const claims = account.claims.filter(c => inPeriod(c.date));
  const approvedExpenses = claims.filter(c => c.status === 'Approved').reduce((n, c) => n + c.approvedAmount, 0);
  const collectedRevenue = account.revenues.filter(r => r.status === 'Collected' && inPeriod(r.collectedDate)).reduce((n, r) => n + r.amount, 0);
  const balances = account.advances.map(a => advanceBalance(account, a));
  return { staff: `${account.staffType}:${account.person}`, name: account.name, role: account.staffType, claimed: claims.reduce((n, c) => n + c.amount, 0), pending: claims.filter(c => c.status === 'Pending').reduce((n, c) => n + c.amount, 0), approvedExpenses, billedRevenue: account.revenues.filter(r => inPeriod(r.date)).reduce((n, r) => n + r.amount, 0), collectedRevenue, contribution: collectedRevenue - approvedExpenses, outstandingAdvance: balances.reduce((n, a) => n + a.outstanding, 0), overdueCount: balances.filter(a => a.overdue).length, excessApprovedExpenses: balances.reduce((n, a) => n + a.excess, 0) };
}
export function receiptMime(buffer) {
  if (buffer.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
