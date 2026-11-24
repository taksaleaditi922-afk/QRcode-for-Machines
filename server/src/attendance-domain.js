// Company attendance dates are IST; timestamps are always UTC instants.
export const dateKey = (value = new Date()) => new Date(new Date(value).getTime() + 330 * 60000).toISOString().slice(0, 10);
export function validDate(value) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value; }
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
export function shiftBounds(day, shift = {}) {
  const start = new Date(`${day}T${shift.start || '09:30'}:00+05:30`);
  let end = new Date(`${day}T${shift.end || '18:30'}:00+05:30`);
  if (end <= start) end = new Date(end.getTime() + 86400000);
  return { start, end };
}
export function calculateAttendance(row, policy = {}, shift = {}, now = new Date()) {
  policy = row.policySnapshot || policy; shift = row.shiftSnapshot || shift;
  if (!row.punchInAt) return { status: row.overrideStatus || (row.punchOutAt ? 'legacy' : 'absent'), grossMinutes: null, breakMinutes: 0, netMinutes: null, lateMinutes: 0, earlyMinutes: 0, overtimeMinutes: 0, breakExceeded: false };
  const start = new Date(row.punchInAt); const end = new Date(row.punchOutAt || now);
  const minutes = (a, b) => Math.max(0, (b - a) / 60000);
  const grossMinutes = minutes(start, end);
  const breakMinutes = (row.breaks || []).reduce((sum, b) => sum + minutes(Math.max(start, new Date(b.start)), Math.min(end, new Date(b.end || end))), 0);
  const netMinutes = Math.max(0, grossMinutes - (policy.breaksPaid ? 0 : breakMinutes));
  const bounds = shiftBounds(row.dateKey, shift);
  const lateMinutes = Math.max(0, minutes(bounds.start, start) - (shift.graceMinutes ?? policy.graceMinutes ?? 15));
  const earlyMinutes = row.punchOutAt ? Math.max(0, minutes(end, bounds.end) - (policy.earlyGraceMinutes ?? 0)) : 0;
  const full = shift.fullDayMinutes ?? policy.fullDayMinutes ?? 480;
  const half = shift.halfDayMinutes ?? policy.halfDayMinutes ?? 240;
  return { status: row.overrideStatus || (!row.punchOutAt ? ((row.breaks || []).some(b => !b.end) ? 'on-break' : 'working') : netMinutes >= full ? 'present' : netMinutes >= half ? 'half-day' : 'absent'), grossMinutes, breakMinutes, netMinutes, lateMinutes, earlyMinutes, overtimeMinutes: policy.overtimeEnabled === false ? 0 : Math.max(0, netMinutes - (policy.overtimeAfterMinutes ?? full)), breakExceeded: breakMinutes > (policy.maxBreakMinutes ?? 60) };
}
export function distanceMeters(a, b) {
  const rad = n => n * Math.PI / 180;
  const dlat = rad(b.latitude - a.latitude), dlon = rad(b.longitude - a.longitude);
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dlon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}
export function absenceStatus(day, policy, shift, holidays, leaves, now = new Date()) {
  if (leaves.some(l => l.status === 'approved' && l.from <= day && l.to >= day)) return 'leave';
  if (holidays.some(h => h.dateKey === day)) return 'holiday';
  if ((shift.weeklyOffs || policy.weeklyOffs || [0]).includes(new Date(day + 'T12:00:00+05:30').getUTCDay())) return 'weekly-off';
  return policy.automaticAbsent !== false && now > shiftBounds(day, shift).end ? 'absent' : 'not-marked';
}
export function validateChanges(changes) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw Object.assign(new Error('Provide correction fields.'), { status: 422 });
  const allowed = ['punchInAt', 'punchOutAt', 'overrideStatus', 'remarks'];
  if (!Object.keys(changes).length) throw Object.assign(new Error('Provide at least one correction field.'), { status: 422 });
  if (Object.keys(changes).some(k => !allowed.includes(k))) throw Object.assign(new Error('Unsupported correction field.'), { status: 422 });
  for (const k of ['punchInAt', 'punchOutAt']) if (changes[k] != null && (!Number.isFinite(Date.parse(changes[k])) || typeof changes[k] !== 'string')) throw Object.assign(new Error('Invalid punch time.'), { status: 422 });
  if (changes.overrideStatus && !['present', 'half-day', 'absent', 'leave', 'holiday', 'weekly-off'].includes(changes.overrideStatus)) throw Object.assign(new Error('Invalid attendance status.'), { status: 422 });
  if (changes.remarks != null && (typeof changes.remarks !== 'string' || changes.remarks.length > 2000)) throw Object.assign(new Error('Invalid remarks.'), { status: 422 });
  return changes;
}
export function validateTimeline(row) {
  const fail = message => { throw Object.assign(new Error(message), { status: 422 }); };
  if (!row.punchInAt && row.breaks?.length) fail('Attendance with recorded breaks must retain a punch in.');
  if (row.punchInAt && row.punchOutAt && new Date(row.punchOutAt) <= new Date(row.punchInAt)) fail('Punch out must be after punch in.');
  if (row.punchInAt && dateKey(row.punchInAt) !== row.dateKey) fail('Punch in must belong to the attendance date (IST).');
  if (row.punchInAt && row.punchOutAt && new Date(row.punchOutAt) - new Date(row.punchInAt) > 36 * 3600000) fail('Workday cannot exceed 36 hours.');
  for (const b of row.breaks || []) if (new Date(b.start) < new Date(row.punchInAt) || (row.punchOutAt && new Date(b.end || b.start) > new Date(row.punchOutAt))) fail('Corrected times must include recorded breaks.');
}
