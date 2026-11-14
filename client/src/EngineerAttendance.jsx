import { useEffect, useState } from 'react';
import { Camera, RefreshCw } from 'lucide-react';
import { request, uploadImage } from './api.js';
import './engineer-attendance.css';

const apiBase = import.meta.env.VITE_API_URL || '';
const localTime = value => new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export default function EngineerAttendance({ token }) {
  const [items, setItems] = useState([]);
  const [today, setToday] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadError('');
    request('/engineer/attendance', { signal: controller.signal, headers: { Authorization: 'Bearer ' + token } })
      .then(data => { setItems(data.items); setToday(data.today); })
      .catch(e => { if (!controller.signal.aborted) setLoadError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, attempt]);

  useEffect(() => {
    if (!photo) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(photo); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function punchOut() {
    if (!photo || submitting || today) return;
    setSubmitting(true); setError(''); setNotice('');
    try {
      const uploaded = await uploadImage(photo, token);
      const result = await request('/engineer/attendance/punch-out', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: JSON.stringify({ punchOutPhoto: uploaded })
      });
      setToday(result.today);
      setItems(current => [result.today, ...current.filter(item => item._id !== result.today._id)]);
      setPhoto(null);
      setNotice('Punch-out recorded successfully.');
    } catch (e) { setError(e.message); }
    finally { setSubmitting(false); }
  }

  return <section className="engineer-attendance">
    <div className="staff-welcome"><span className="eyebrow">YOUR WORK HOURS</span><h1>Attendance</h1><p>Punch out at the end of your workday with a selfie. Your attendance record will be visible to admin.</p></div>
    {!loading && !loadError && <section className="panel engineer-punchout">
      <div><h2>{today ? 'You have punched out today' : 'Punch out for today'}</h2><p>{today ? `Recorded ${localTime(today.punchOutAt)} (IST)` : 'Take a selfie to record your punch-out.'}</p></div>
      {!today && <><label className="engineer-selfie-picker"><Camera size={19} /><span>{photo ? 'Retake punch-out selfie' : 'Take punch-out selfie'}</span><input type="file" accept="image/jpeg,image/png,image/webp" capture="user" onChange={event => { setPhoto(event.target.files?.[0] || null); setError(''); setNotice(''); }} /></label>{preview && <img className="engineer-selfie-preview" src={preview} alt="Punch-out selfie preview" />}<button type="button" className="button button-primary" disabled={!photo || submitting} onClick={punchOut}>{submitting ? 'Saving punch-out…' : 'Punch out'}</button></>}
      {notice && <p className="info-note" role="status">{notice}</p>}
      {error && <div className="alert-error" role="alert">{error}</div>}
    </section>}
    {loading ? <p role="status">Loading attendance…</p> : loadError ? <div className="alert-error" role="alert">{loadError} <button className="button button-outline" onClick={() => setAttempt(value => value + 1)}><RefreshCw size={15} /> Try again</button></div> : null}
    {!loading && !loadError && !items.length && <div className="empty-state"><Camera size={26} /><b>No punch-out records yet</b><span>Your saved punch-out selfies will appear here.</span></div>}
    {!loading && !loadError && items.length > 0 && <div className="engineer-attendance-list">{items.map(item => <article className="engineer-attendance-record" key={item._id}><div><small>Punched out · {localTime(item.punchOutAt)}</small><h3>{item.engineerName}</h3><p>{item.dateKey}</p></div><a href={apiBase + item.punchOutPhoto.url} target="_blank" rel="noreferrer"><img src={apiBase + item.punchOutPhoto.url} alt={`${item.engineerName} punch-out selfie`} />View selfie</a></article>)}</div>}
  </section>;
}
