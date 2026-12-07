const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
function dateKey(value) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(calendar.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function addWarrantyMonths(value, months) {
  const key = dateKey(value); if (!key) return null;
  const [year, month, day] = key.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}
export function machineWarranty(machine, now = new Date()) {
  const purchaseLimit = addWarrantyMonths(machine.purchaseDate, 12);
  const installationLimit = addWarrantyMonths(machine.installationDate, 15);
  const expiry = [purchaseLimit, installationLimit].filter(Boolean).sort()[0] || null;
  const complete = Boolean(purchaseLimit && installationLimit);
  return {
    warrantyExpiryDate: expiry,
    warrantyDaysRemaining: expiry ? Math.max(0, (Date.parse(expiry) - Date.parse(dateKey(now))) / 86400000) : null,
    warrantyCalculationComplete: complete,
    warrantyStatus: expiry && dateKey(now) > expiry ? 'Expired' : complete ? 'Active' : 'Dates pending'
  };
}
