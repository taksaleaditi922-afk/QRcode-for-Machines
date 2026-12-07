const labels = { present: 'Present', working: 'Present', 'on-break': 'Present', absent: 'Absent', 'half-day': 'Half day', leave: 'Leave', holiday: 'Holiday', 'weekly-off': 'Week off', 'not-marked': 'Not marked', legacy: 'Missing punch in' };
export function monthRange(month) {
  return { from: month + '-01', to: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10) };
}
export default function AttendanceCalendar({ month, items, onSelect }) {
  const range = monthRange(month);
  const byDate = new Map(items.map(item => [item.dateKey, item]));
  const firstWeekday = new Date(range.from + 'T00:00:00Z').getUTCDay();
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const days = Array.from({ length: Number(range.to.slice(8)) }, (_, i) => {
    const dateKey = month + '-' + String(i + 1).padStart(2, '0');
    return byDate.get(dateKey) || { dateKey, status: 'not-marked' };
  });
  const counts = [
    ['present', 'Present', days.filter(d => ['present', 'working', 'on-break'].includes(d.status)).length],
    ['absent', 'Absent', days.filter(d => d.status === 'absent').length],
    ['half-day', 'Half day', days.filter(d => d.status === 'half-day').length],
    ['leave', 'Leave', days.filter(d => d.status === 'leave').length],
    ['weekly-off', 'Week off', days.filter(d => d.status === 'weekly-off' && d.dateKey <= today).length]
  ];
  return <section className="panel attendance-month-panel" aria-label="Monthly attendance">
    <div className="attendance-month-summary">{counts.map(([status, label, count]) => <div className={'attendance-count attendance-count-' + status} key={status}><span>{label}</span><strong>{count}</strong></div>)}</div>
    <div className="attendance-calendar" aria-label="Attendance calendar">
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <span className="attendance-weekday" key={d}>{d}</span>)}
      {Array.from({ length: firstWeekday }, (_, i) => <span key={'space-' + i} aria-hidden="true" />)}
      {days.map(item => {
        const future = item.dateKey > today && item.status === 'not-marked';
        return <button type="button" key={item.dateKey} disabled={future} className={'attendance-day attendance-day-' + item.status + (item.dateKey === today ? ' attendance-day-today' : '')} aria-label={`${item.dateKey}: ${labels[item.status] || item.status}`} aria-current={item.dateKey === today ? 'date' : undefined} title={labels[item.status] || item.status} onClick={() => onSelect(item)}><b>{item.dateKey.slice(8)}</b>{item.lateMinutes > 0 && <small>LATE</small>}</button>;
      })}
    </div>
    <div className="attendance-legend">{[['present', 'Present'], ['absent', 'Absent'], ['half-day', 'Half day'], ['leave', 'Leave'], ['weekly-off', 'Week off / holiday'], ['not-marked', 'Not marked / upcoming']].map(([status, label]) => <span key={status}><i className={'attendance-day-' + status} />{label}</span>)}</div>
  </section>;
}

const time = value => value ? new Date(value).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) : 'Not recorded';
const photoUrl = photo => (import.meta.env.VITE_API_URL || '') + photo.url;
export function AttendanceDayDetails({ item, close, onEdit }) {
  return <div className="attendance-modal" role="dialog" aria-modal="true" aria-label="Attendance details"><section className="panel form-stack attendance-day-details">
    <div className="attendance-detail-heading"><div><h2>{item.engineerName || 'Attendance'}</h2><p>{new Date(item.dateKey + 'T12:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}</p></div><button className="button button-outline button-sm" onClick={close}>Close</button></div>
    <div className="attendance-status-options">{['absent', 'half-day', 'present', 'weekly-off', 'holiday', 'leave'].map(status => <button type="button" key={status} disabled={!onEdit} aria-pressed={item.status === status || status === 'present' && ['working', 'on-break'].includes(item.status)} className={'attendance-status-chip attendance-status-' + status} onClick={() => onEdit(item, status)}>{labels[status]}</button>)}</div>
    <p>{item.shiftName || 'Assigned shift'} · {labels[item.status] || item.status}{item.lateMinutes > 0 && ` · ${Math.floor(item.lateMinutes)} minutes late`}</p>
    <div className="attendance-punch-timeline">{['punchIn', 'punchOut'].map(key => {
      const location = item[key + 'Location'], photo = item[key + 'Photo'];
      return <article key={key} className="attendance-punch-event">{photo ? <a href={photoUrl(photo)} target="_blank" rel="noreferrer"><img src={photoUrl(photo)} alt={key === 'punchIn' ? 'Punch-in selfie' : 'Punch-out selfie'} /></a> : <span className="attendance-photo-placeholder">No selfie</span>}<div><h3>{time(item[key + 'At'])} <span>· {key === 'punchIn' ? 'In' : 'Out'}</span></h3><small>{item.shiftName}</small>{location ? <p><a href={`https://www.google.com/maps?q=${location.latitude},${location.longitude}`} target="_blank" rel="noreferrer">{location.name || item.policySnapshot?.locationName || 'View punch location'}<br />{location.latitude}, {location.longitude}</a>{location.accuracy != null && <small>Accuracy: {Math.round(location.accuracy)} m</small>}</p> : <p>Location not recorded</p>}{onEdit && <button type="button" className="button button-outline button-sm" onClick={() => onEdit(item, undefined, key + 'At')}>{item[key + 'At'] ? 'Edit' : 'Add'} {key === 'punchIn' ? 'punch in' : 'punch out'}</button>}</div></article>;
    })}</div>
    <p>Working time: {item.netMinutes == null ? 'Not available' : `${Math.floor(item.netMinutes / 60)}h ${Math.floor(item.netMinutes % 60)}m`} · Break: {Math.floor(item.breakMinutes || 0)}m · Overtime: {Math.floor(item.overtimeMinutes || 0)}m</p>
    <p>{item.remarks || 'No notes added.'}</p>{onEdit && <button className="button button-outline" onClick={() => onEdit(item)}>Edit times / add note</button>}
    {(item.audit?.length > 0 || item.breaks?.length > 0) && <details><summary>Breaks & audit history</summary>{(item.breaks || []).map((b, i) => <p key={i}>{time(b.start)} → {time(b.end)}</p>)}{(item.audit || []).map((a, i) => <details key={i}><summary>{new Date(a.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} · {a.action}</summary><p>{a.remarks}</p><pre>{JSON.stringify({ before: a.before, after: a.after }, null, 2)}</pre></details>)}</details>}
  </section></div>;
}
