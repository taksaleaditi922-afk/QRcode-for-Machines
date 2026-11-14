import { useEffect, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { request } from './api.js';
import './admin-attendance.css';

const apiBase = import.meta.env.VITE_API_URL || '';
const localTime = value => new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export default function AdminAttendance() {
  const [data, setData] = useState({ items: [], total: 0, page: 1, pages: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    request(`/admin/engineer-attendance?page=${page}&limit=20`, { signal: controller.signal })
      .then(setData)
      .catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, attempt]);

  return <section className="admin-attendance">
    <div className="management-page-heading"><div><span className="eyebrow">FIELD TEAM</span><h1>Engineer attendance</h1><p>Review daily punch-out times and selfies. This page is separate from the main dashboard.</p></div><button type="button" className="button button-outline" disabled={loading} onClick={() => setAttempt(value => value + 1)}><RefreshCw size={15} /> Refresh</button></div>
    <div className="admin-attendance-summary panel"><Camera size={19} /><span><b>{data.total}</b> punch-out records</span></div>
    {loading ? <p role="status">Loading attendance records…</p> : error ? <div className="alert-error" role="alert">{error} <button type="button" className="button button-outline" onClick={() => setAttempt(value => value + 1)}>Try again</button></div> : !data.items.length ? <div className="panel admin-attendance-empty"><Camera size={25} /><b>No engineer punch-outs recorded yet</b><span>When an engineer punches out with a selfie, the record will appear here.</span></div> : <>
      <div className="admin-attendance-list">{data.items.map(item => <article className="panel admin-attendance-record" key={item._id}><div className="admin-attendance-details"><span className="eyebrow">{item.dateKey}</span><h2>{item.engineerName}</h2><p>Punched out {localTime(item.punchOutAt)}</p></div><a href={apiBase + item.punchOutPhoto.url} target="_blank" rel="noreferrer"><img src={apiBase + item.punchOutPhoto.url} alt={`${item.engineerName} punch-out selfie`} /><span>View selfie</span></a></article>)}</div>
      <nav className="admin-attendance-pagination" aria-label="Attendance pages"><button type="button" className="button button-outline button-sm" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)}><ChevronLeft size={16} /> Previous</button><span>Page {data.page} of {Math.max(1, data.pages)}</span><button type="button" className="button button-outline button-sm" disabled={page >= data.pages || loading} onClick={() => setPage(current => current + 1)}>Next <ChevronRight size={16} /></button></nav>
    </>}
  </section>;
}
