import { useEffect, useState } from 'react';
import { request } from './api.js';
import './installation-assignment.css';

export default function EngineerAssignments({ token }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const call = (path, options = {}) => request(path, { ...options, headers: { Authorization: `Bearer ${token}` } });

  async function load(signal) {
    setError('');
    const data = await call('/engineer/assigned-installations', { signal });
    if (!signal?.aborted) setItems(data.items);
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    load(controller.signal).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token]);

  async function start(machine) {
    setBusy(machine._id);
    setError('');
    try {
      await call(`/engineer/assigned-installations/${machine._id}/start`, { method: 'POST' });
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  return <section className="engineer-assignments">
    <div className="staff-welcome"><span className="eyebrow">YOUR WORK QUEUE</span><h1>My assigned installations</h1><p>Each assigned machine QR is listed separately. Open its QR to complete installation.</p></div>
    {loading && <p role="status">Loading assigned installations…</p>}
    {error && <div className="alert-error" role="alert">{error}</div>}
    {!loading && !items.length && !error && <section className="panel"><p className="muted">You do not have any assigned installations right now.</p></section>}
    {items.map(machine => <article className="panel engineer-assignment-card" key={machine._id}>
      <header><div><span className="eyebrow">{machine.quotation?.number || machine.orderNumber}</span><h2>{machine.customer?.name || 'Customer'}</h2></div><span className="role-pill">{machine.installationStatus}</span></header>
      <p>{machine.customer?.address || 'No address recorded'}</p>
      <p><b>QR:</b> {machine.machineCode} · <b>Assigned:</b> {machine.assignedAt ? new Date(machine.assignedAt).toLocaleString('en-IN') : '—'}</p>
      {machine.installationStatus === 'Assigned' && <button className="button button-outline" disabled={busy === machine._id} onClick={() => start(machine)}>{busy === machine._id ? 'Updating…' : 'Start installation'}</button>}
      <div className="engineer-assignment-machines"><a href={`/m/${machine.machineCode}/engineer`}><img src={machine.qrImage || `/api/qr/${machine.machineCode}.png`} alt={`Machine QR ${machine.machineCode}`} /><span><b>{machine.productType || machine.model || 'Machine'}</b><small>{machine.machineCode} · {machine.status}</small></span><strong>{machine.status === 'installed' ? 'Installed' : 'Open installation'}</strong></a></div>
    </article>)}
  </section>;
}
