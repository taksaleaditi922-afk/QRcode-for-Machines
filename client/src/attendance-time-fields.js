// Attendance workdays and form times are expressed in India Standard Time.
export function attendanceLocalDateTime(value) {
  return value ? new Date(new Date(value).getTime() + 330 * 60000).toISOString().slice(0, 16) : '';
}

export function attendanceTimeChanges(dateKey, values) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw new Error('Select an attendance date.');
  const nextDay = new Date(`${dateKey}T00:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const nextDate = nextDay.toISOString().slice(0, 10);
  return Object.fromEntries(Object.entries(values).filter(([key, value]) => key !== 'punchOutNextDay' && value !== '').map(([key, value]) => {
    if (value === 'auto') return [key, null];
    if (key === 'punchInAt' || key === 'punchOutAt') {
      const date = key === 'punchOutAt' && values.punchOutNextDay ? nextDate : dateKey;
      return [key, new Date(`${date}T${value}:00+05:30`).toISOString()];
    }
    return [key, value];
  }));
}
