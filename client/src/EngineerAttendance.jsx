import { useEffect, useState } from 'react';
import { request } from './api.js';
import AttendanceControls from './AttendanceControls.jsx';
import './engineer-attendance.css';
const apiBase = import.meta.env.VITE_API_URL || '';
export default function EngineerAttendance({ token }) {
  const [items, setItems] = useState([]), [error, setError] = useState('');
  useEffect(() => { const controller = new AbortController(); request('/engineer/attendance', { signal: controller.signal, headers: { Authorization: 'Bearer ' + token } }).then(data => setItems(data.items.filter(i => i.punchOutPhoto?.url))).catch(e => { if (!controller.signal.aborted) setError(e.message); }); return () => controller.abort(); }, [token]);
  return <section className="engineer-attendance"><div className="staff-welcome"><span className="eyebrow">YOUR WORK HOURS</span><h1>Attendance</h1><p>Record your daily work hours, breaks and requests. Installation attendance remains in your job reports.</p></div><AttendanceControls token={token} /><details><summary>Existing punch-out photographs</summary>{error && <p className="alert-error">{error}</p>}<div className="engineer-attendance-list">{items.map(item => <article className="engineer-attendance-record" key={item._id}><div><small>Punched out · {new Date(item.punchOutAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</small><h3>{item.engineerName}</h3><p>{item.dateKey}</p></div><a href={apiBase + item.punchOutPhoto.url} target="_blank" rel="noreferrer"><img src={apiBase + item.punchOutPhoto.url} alt={`${item.engineerName} punch-out selfie`} />View selfie</a></article>)}</div></details></section>;
}
