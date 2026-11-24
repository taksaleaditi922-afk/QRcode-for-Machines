import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAttendance, shiftBounds, dateKey, distanceMeters, absenceStatus, validateChanges, validateTimeline, validDate } from '../src/attendance-domain.js';
const at = s => new Date('2026-11-16T' + s + ':00+05:30');
const policy = { graceMinutes: 15, fullDayMinutes: 480, halfDayMinutes: 240, overtimeAfterMinutes: 480, breaksPaid: false };
test('configured example deducts breaks and allows grace', () => {
  const r = calculateAttendance({ dateKey: '2026-11-16', punchInAt: at('09:42'), punchOutAt: at('18:45'), breaks: [{ start: at('13:00'), end: at('13:30') }] }, policy);
  assert.equal(r.grossMinutes, 543); assert.equal(r.netMinutes, 513); assert.equal(r.breakMinutes, 30); assert.equal(r.lateMinutes, 0); assert.equal(r.overtimeMinutes, 33); assert.equal(r.status, 'present');
});
test('late, early and half-day thresholds use policy snapshots', () => {
  const r = calculateAttendance({ dateKey: '2026-11-16', punchInAt: at('10:00'), punchOutAt: at('14:00'), policySnapshot: policy }, { fullDayMinutes: 1 });
  assert.equal(r.status, 'half-day'); assert.equal(r.lateMinutes, 15); assert.equal(r.earlyMinutes, 270);
});
test('overnight shifts use the original workday', () => {
  const shift = { start: '22:00', end: '06:00' };
  const bounds = shiftBounds('2026-11-16', shift); assert.equal(bounds.end - bounds.start, 8 * 3600000);
  const r = calculateAttendance({ dateKey: '2026-11-16', punchInAt: bounds.start, punchOutAt: bounds.end }, policy, shift); assert.equal(r.status, 'present'); assert.equal(r.earlyMinutes, 0);
});
test('multiple breaks and a currently open break are counted once', () => {
  const row = { dateKey: '2026-11-16', punchInAt: at('09:30'), breaks: [{ start: at('10:30'), end: at('10:45') }, { start: at('12:00') }] };
  const r = calculateAttendance(row, policy, {}, at('12:30')); assert.equal(r.status, 'on-break'); assert.equal(r.breakMinutes, 45); assert.equal(r.netMinutes, 135);
  assert.equal(calculateAttendance(row, { ...policy, breaksPaid: true }, {}, at('12:30')).netMinutes, 180);
});
test('historical punch-out only attendance has unknown hours', () => { const r = calculateAttendance({ punchOutAt: at('18:00') }); assert.equal(r.status, 'legacy'); assert.equal(r.netMinutes, null); });
test('leave, holiday, weekly off and end-of-shift absent precedence', () => {
  const key = '2026-11-16'; const leaves = [{ from: key, to: key, status: 'approved' }];
  assert.equal(absenceStatus(key, policy, {}, [{ dateKey: key }], leaves, at('20:00')), 'leave');
  assert.equal(absenceStatus(key, policy, {}, [{ dateKey: key }], [], at('20:00')), 'holiday');
  assert.equal(absenceStatus('2026-11-15', policy, {}, [], [], at('20:00')), 'weekly-off');
  assert.equal(absenceStatus(key, policy, {}, [], [], at('12:00')), 'not-marked');
  assert.equal(absenceStatus(key, policy, {}, [], [], at('20:00')), 'absent');
  assert.equal(absenceStatus(key, { automaticAbsent: false }, {}, [], [], at('20:00')), 'not-marked');
});
test('IST date boundaries and invalid dates', () => { assert.equal(dateKey('2026-11-15T20:00:00Z'), '2026-11-16'); assert.equal(validDate('2026-02-30'), false); assert.equal(validDate('2026-11-16'), true); });
test('GPS distance and timeline validation', () => {
  assert.equal(distanceMeters({ latitude: 10, longitude: 20 }, { latitude: 10, longitude: 20 }), 0);
  assert.ok(distanceMeters({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 }) > 111000);
  assert.throws(() => validateChanges({ engineer: 'other' })); assert.throws(() => validateChanges({ punchInAt: 'invalid' }));
  assert.throws(() => validateTimeline({ dateKey: '2026-11-16', punchInAt: at('12:00'), punchOutAt: at('11:00') }));
});
