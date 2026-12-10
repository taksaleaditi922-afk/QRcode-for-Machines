import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { request } from './api.js';
import { groupInstallationMachines } from './installation-groups.js';
import './installation-assignment.css';

export const groupEngineerAssignments = items => groupInstallationMachines(items, machine => `${machine.orderId}|${machine.customer?._id || machine.customer?.name || ''}`);

export default function EngineerAssignments({ token }) {
  const navigate = useNavigate();
  const location = useLocation();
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

  async function openInstallation(group) {
    const machine = group.machines.find(item => item.installationStatus === 'In progress') || group.machines.find(item => item.installationStatus === 'Assigned');
    if (!machine) return;
    setBusy(group.key);
    setError('');
    try {
      if (machine.installationStatus === 'Assigned') {
        await call(`/engineer/assigned-installations/${machine._id}/start`, { method: 'POST' });
      }
      navigate(`/m/${encodeURIComponent(machine.machineCode)}/engineer`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  const groups = groupEngineerAssignments(items);
  return <section className="engineer-assignments">
    <Link className="button button-outline button-sm" to="/engineer">My service tickets</Link>
    <div className="staff-welcome"><span className="eyebrow">YOUR WORK QUEUE</span><h1>My assigned installations</h1><p>Your assigned machines are listed below. Start or open a machine to complete its installation.</p></div>
    {location.state?.notice && <div className="info-note" role="status">{location.state.notice}</div>}
    {loading && <p role="status">Loading assigned installations…</p>}
    {error && <div className="alert-error" role="alert">{error}</div>}
    {!loading && !items.length && !error && <section className="panel"><p className="muted">You do not have any assigned installations right now.</p></section>}
    {groups.map(group => {
      const machine = group.machines.find(item => item.installationStatus === 'In progress') || group.machines.find(item => item.installationStatus === 'Assigned');
      const inProgress = group.machines.filter(item => item.installationStatus === 'In progress').length;
      return <article className="panel engineer-assignment-card" key={group.key}>
        <header><div><span className="eyebrow">{group.machines[0].quotation?.number || group.machines[0].orderNumber}</span><h2>{group.machines[0].customer?.name || 'Customer'}</h2></div><span className="role-pill">{inProgress ? `${inProgress} in progress` : 'Assigned'}</span></header>
        <p>{group.machines[0].customer?.address || 'No address recorded'}</p>
        <div className="engineer-assignment-product"><b>{group.productType}{group.model ? ` - ${group.model}` : ''}</b><small>{group.machines.length} {group.machines.length === 1 ? 'machine' : 'machines'}</small></div>
        {group.machines.some(item => item.extendedWarranty === true) && <p className="info-note">Extended warranty recorded by sales. Check the agreed coverage terms.</p>}
        {machine && <button className="button button-outline" disabled={busy === group.key} onClick={() => openInstallation(group)}>{busy === group.key ? 'Opening…' : machine.installationStatus === 'In progress' ? 'Continue installation' : 'Start installation'}</button>}
      </article>;
    })}
  </section>;
}
