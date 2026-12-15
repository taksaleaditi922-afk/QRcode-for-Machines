import test from 'node:test';
import assert from 'node:assert/strict';
import { attendanceLocalDateTime, attendanceTimeChanges } from '../../client/src/attendance-time-fields.js';

test('attendance correction combines the selected date and IST times', () => {
  assert.deepEqual(attendanceTimeChanges('2026-12-15', { punchInAt: '09:30', punchOutAt: '18:30', overrideStatus: '', remarks: '' }), {
    punchInAt: '2026-12-15T04:00:00.000Z', punchOutAt: '2026-12-15T13:00:00.000Z'
  });
});

test('overnight punch-out uses the following date and preserves blank values', () => {
  assert.deepEqual(attendanceTimeChanges('2026-12-31', { punchInAt: '', punchOutAt: '06:00', punchOutNextDay: true, overrideStatus: 'auto' }), {
    punchOutAt: '2027-01-01T00:30:00.000Z', overrideStatus: null
  });
  assert.equal(attendanceLocalDateTime('2027-01-01T00:30:00.000Z'), '2027-01-01T06:00');
});
