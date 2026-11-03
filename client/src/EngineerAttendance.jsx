import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { request } from './api.js';

export default function EngineerAttendance({ token }) {
  const [items, setItems] = useState([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError('');
    request('/engineer/attendance', { signal: controller.signal, headers: { Authorization: `Bearer ${token}` } }).then(data => setItems(data.items)).catch(e => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, attempt]);
  return <section><div className="staff-welcome"><span className="eyebrow">YOUR SITE VISITS</span><h1>Attendance</h1><p>Attendance photos and GPS are recorded when you submit an installation or service report.</p></div>
    {loading ? <p role="status">Loading attendance…</p> : error ? <div className="alert-error" role="alert">{error} <button className="button button-outline" onClick={() => setAttempt(attempt + 1)}>Try again</button></div> : !items.length ? <div className="empty-state"><Camera size={26} /><b>No attendance recorded yet</b><span>Open your installation QR or a job and submit its report with a site photo and GPS.</span></div> : <div className="engineer-attendance-list">{items.map(item => <article className="engineer-attendance-record" key={item.id}><small>{item.type} · {new Date(item.at).toLocaleString()}</small><h3>{item.customerName || 'Site visit'}</h3><p>{item.reference}</p><a href={item.photo.url} target="_blank" rel="noreferrer"><img src={item.photo.url} alt="Attendance at the job site" />View attendance photo</a>{Number.isFinite(item.location?.latitude) && Number.isFinite(item.location?.longitude) ? <p><a href={`https://www.google.com/maps?q=${item.location.latitude},${item.location.longitude}`} target="_blank" rel="noreferrer">GPS: {item.location.latitude.toFixed(5)}, {item.location.longitude.toFixed(5)}</a></p> : <p className="muted">GPS was not recorded.</p>}</article>)}</div>}
  </section>;
}
