import { customerEditPayload } from './customer-edit.js';
import { captureLocation } from './location.js';
import LinkQR from './qr/LinkQR.jsx';
import { useEffect, useRef, useState } from 'react';
import { downloadFile, request } from './api.js';
import './field.css';
const blank = { name: '', mobile: '', address: '', city: '', state: '', pinCode: '', ownerName: '', managerName: '', managerMobile: '', source: 'Visit', grade: 'B', creditDays: 0, creditLimit: 0, competitorBrands: '', recordType: 'crm' };
const display = value => value == null || value === '' ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);
export default function CustomerDirectory({ token, role, onChanged, createOnly = false, onSaved, onCancel, onSelect }) {
  const [customers, setCustomers] = useState([]); const [search, setSearch] = useState(''); const [selected, setSelected] = useState(() => createOnly ? { ...blank } : null);
  const [history, setHistory] = useState([]); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true);
  const [fieldErrors, setFieldErrors] = useState({});
  const [exporting, setExporting] = useState(false);
  const saveFeedback = useRef(null);
  const historyRequest = useRef(0); const gpsRequest = useRef(0);
  const [gpsStatus, setGpsStatus] = useState(''); const [gpsMessage, setGpsMessage] = useState('');
  useEffect(() => () => { gpsRequest.current++; }, []);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const admin = role === 'admin'; const editable = admin || role === 'sales';
  const call = (path, options = {}) => request(path, { ...options, headers: { Authorization: `Bearer ${token}` } });
  async function load() { setLoading(true); try { const data = await call('/field/customers'); setCustomers(data.items.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))); } finally { setLoading(false); } }
  async function exportCustomers() { setExporting(true); setError(''); try { await downloadFile('/field/customers/export.xlsx', 'customers.xlsx'); } catch (e) { setError(e.message); } finally { setExporting(false); } }
  useEffect(() => { load().catch(e => setError(e.message)); }, [token]);
  async function choose(c) { setFieldErrors({}); gpsRequest.current++; setGpsStatus(''); setGpsMessage(''); const revision = ++historyRequest.current; setSelected({ ...c }); onSelect?.(c); setHistory([]); setError(''); setNotice(''); if (admin && c._id) { try { const data = await call(`/field/customers/${c.recordType}/${c._id}/history`); if (revision === historyRequest.current) setHistory(data.items); } catch (e) { setError(e.message); } } }
  useEffect(() => { if (error) saveFeedback.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [error]);
  async function save(e) {
    e.preventDefault(); if (busy) return; setFieldErrors({}); gpsRequest.current++; if (gpsStatus === 'locating') { setGpsStatus(''); setGpsMessage(''); } setBusy(true); setError(''); setNotice('');
    try {
      const payload = customerEditPayload(selected, role);
      if (role === 'sales' && !selected._id && !payload.location) throw new Error('Capture GPS at the customer site, or enter both coordinates, so this customer can appear in Nearby.');
      const result = await call(selected._id ? `/field/customers/${selected.recordType}/${selected._id}` : '/sales/customers', { method: selected._id ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      if (!result?._id || !Number.isInteger(result.version)) throw new Error('The server did not confirm the save. Your changes are retained; refresh the directory before retrying.');
      const saved = { ...result, recordType: selected.recordType };
      setCustomers(current => [saved, ...current.filter(c => !(c._id === saved._id && c.recordType === saved.recordType))]);
      setSelected(current => current && current._id === selected._id && current.recordType === selected.recordType ? saved : current);
      setGpsStatus(''); setGpsMessage(''); setNotice('Customer details saved. The change is recorded for admin review.');
      if (admin) call(`/field/customers/${saved.recordType}/${saved._id}/history`).then(data => setHistory(data.items)).catch(() => {});
      if (!selected._id) onSaved?.(saved);
      try { onChanged?.(); } catch { /* Saving is already confirmed by the API. */ }
    } catch (e) { setError(e.message); setFieldErrors(Object.fromEntries((e.errors || []).map(issue => [issue.path, issue.msg]))); } finally { setBusy(false); }
  }
  async function removeCustomer() {
    const target = deleteTarget; if (!target || !admin) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await call(`/field/customers/${target.recordType}/${target._id}`, { method: 'DELETE', body: JSON.stringify({ version: target.version }) });
      setCustomers(current => current.filter(c => !(c._id === target._id && c.recordType === target.recordType)));
      setSelected(current => current?._id === target._id && current?.recordType === target.recordType ? null : current);
      historyRequest.current++; setHistory([]); setDeleteTarget(null);
      setNotice(`${target.name} deleted. Existing machine, service and financial history is retained.`); onChanged?.();
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  }
  async function gps() {
    const requestId = ++gpsRequest.current; setGpsStatus('locating'); setGpsMessage('Finding your location. Allow access if your browser asks.');
    try {
      const position = await captureLocation();
      if (gpsRequest.current !== requestId) return;
      setSelected(current => current ? { ...current, location: { latitude: position.latitude, longitude: position.longitude }, locationSource: 'gps', geocodingStatus: 'located' } : current);
      setGpsMessage('GPS captured. Looking up the address with OpenStreetMap…');
      try {
        const address = await call(`/field/location/reverse?latitude=${encodeURIComponent(position.latitude)}&longitude=${encodeURIComponent(position.longitude)}`);
        if (gpsRequest.current !== requestId) return;
        setSelected(current => current ? { ...current, address: address.address || current.address, city: address.city || current.city, state: address.state || current.state, pinCode: address.pinCode || current.pinCode } : current);
        setGpsStatus('captured');
        setGpsMessage(`Address, city, state and PIN code filled from GPS. Please verify the address before saving${position.accuracy !== undefined ? ` (GPS accuracy approximately ${Math.round(position.accuracy)} m).` : '.'}`);
      } catch (error) {
        if (gpsRequest.current === requestId) { setGpsStatus('error'); setGpsMessage(`GPS was captured, but the address lookup failed: ${error.message}`); }
      }
    } catch (error) { if (gpsRequest.current === requestId) { setGpsStatus('error'); setGpsMessage(error.message); } }
  }
  const field = (key, label, type = 'text') => <>
    <label className="field-label" key={key}>{label}{key === 'address' ? <textarea name={key} rows={3} minLength={5} maxLength={1000} aria-invalid={Boolean(fieldErrors[key])} readOnly={!editable} required value={selected[key] ?? ''} onChange={e => setSelected({ ...selected, [key]: e.target.value })} /> : <input name={key} type={type} minLength={key === 'name' ? 2 : undefined} maxLength={key === 'name' ? 150 : ['city', 'state'].includes(key) ? 120 : key === 'pinCode' ? 12 : undefined} aria-invalid={Boolean(fieldErrors[key])} readOnly={!editable} required={['name', 'mobile', 'address'].includes(key)} min={type === 'number' ? 0 : undefined} value={selected[key] ?? ''} onChange={e => setSelected({ ...selected, [key]: type === 'number' ? Number(e.target.value) : e.target.value })} />}{fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}</label>
    {key === 'address' && <><div className="directory-address-parts">{field('city', 'City')}{field('state', 'State')}{field('pinCode', 'PIN code')}</div><small className="muted">Address lookup: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></small></>}
  </>;
  const filtered = customers.filter(c => `${c.name} ${c.mobile} ${c.address} ${c.city || ''} ${c.state || ''} ${c.pinCode || ''} ${c.serialNumber || ''}`.toLowerCase().includes(search.toLowerCase()));
  return <section className={'customer-directory' + (createOnly ? ' directory-create-only' : '')}><div className="field-section-heading"><div><h2>Customer directory</h2><p>All CRM and registered machine customers, shared with sales and engineers.</p></div>{admin && <button className="button button-primary" onClick={() => choose(blank)}>Add customer</button>}</div>
    {!selected && error && <div className="alert-error" role="alert">{error}</div>}{!selected && notice && <div className="info-note" role="status">{notice}</div>}
    {admin && deleteTarget && <section className="directory-delete-confirm" role="alertdialog" aria-modal="false" aria-labelledby="delete-customer-title"><h3 id="delete-customer-title">Delete {deleteTarget.name}?</h3><p>This removes the customer from active customer lists. Linked machines, quotations, service records and financial history are kept.</p><div className="directory-delete-actions"><button type="button" className="button button-danger" disabled={busy} onClick={removeCustomer}>{busy ? 'Deleting…' : 'Confirm delete'}</button><button type="button" className="button button-outline" disabled={busy} onClick={() => setDeleteTarget(null)}>Cancel</button></div></section>}
    <div className={'directory-grid' + (selected ? ' has-selection' : '')}><section className="panel directory-list">{role === 'sales' && <div className="directory-sales-toolbar"><div><b>Shared customers</b><small>Search first, or add a new customer.</small></div><button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => choose({ ...blank })}>+ Add customer</button></div>}<label className="field-label">Search customers<input placeholder="Search name or phone" value={search} onChange={e => setSearch(e.target.value)} /></label><div className="directory-count"><span>Showing {Math.min(6, filtered.length)} recent of {filtered.length} matching customers</span><button className="button button-outline button-sm" disabled={exporting || loading} onClick={exportCustomers}>{exporting ? 'Preparing Excel…' : 'View all / Download Excel'}</button><button className="button button-outline button-sm" disabled={busy || loading} onClick={() => { setError(''); load().catch(e => setError(e.message)); }}>Refresh</button></div>{loading ? <p role="status">Loading customers…</p> : filtered.length ? filtered.slice(0, 6).map(c => <button key={c.recordType + c._id} className={'directory-person ' + (selected?._id === c._id && selected?.recordType === c.recordType ? 'selected' : '')} onClick={() => choose(c)}><span><b>{c.name}</b><small>{c.mobile}</small><small>{c.address || 'No address recorded'}</small>{admin && c.createdByName && <small>Added by {c.createdByName}</small>}{admin && c.lastEditedAt && <small>Edited by {c.lastEditedBy} · {new Date(c.lastEditedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</small>}</span><span className="directory-kind">{c.recordType === 'crm' ? 'CRM' : 'Registered'}</span></button>) : <p>No customers match your search.</p>}</section>
    <section className="panel directory-details">{!selected ? <div className="directory-empty"><h3>Select a customer</h3><p>{editable ? 'View and update their contact details.' : 'View their contact and equipment details.'}</p></div> : <><div className="field-section-heading"><h3>{selected._id ? selected.name : 'Add customer'}</h3><div className="directory-delete-actions">{admin && selected._id && <button type="button" className="button button-danger button-sm" disabled={busy} onClick={() => { setError(''); setDeleteTarget({ ...selected }); }}>Delete customer</button>}<button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => createOnly ? onCancel?.() : setSelected(null)}>Close</button></div></div>{selected.serialNumber && <p className="directory-equipment">Machine: {selected.productType} · {selected.model} · Serial {selected.serialNumber}</p>}{role === 'engineer' && selected._id && <LinkQR key={selected.recordType + selected._id} customer={selected} token={token} />}<form className="form-stack" onSubmit={save} onInvalidCapture={e => { const label = e.target.closest('label')?.firstChild?.textContent?.trim() || 'This field'; setError(`${label}: ${e.target.validationMessage}`); }}><fieldset className="directory-form-fields" disabled={busy}>{field('name', 'Customer / business name')}{field('mobile', 'Contact number', 'tel')}{field('address', 'Complete address')}{field('ownerName', 'Owner name')}{field('managerName', 'Manager name')}{field('managerMobile', 'Manager contact', 'tel')}<section className="directory-location"><b>Customer location{role === 'sales' && !selected._id ? ' (required)' : ''}</b><p className="muted">{gpsStatus === 'captured' ? 'Coordinates captured - not saved yet' : selected.geocodingStatus === 'located' ? (selected.locationSource === 'gps' ? 'GPS location saved' : 'Located from address') : 'No location saved yet'}</p>{editable && <button type="button" className="button button-outline" disabled={busy || gpsStatus === 'locating'} onClick={gps}>{gpsStatus === 'locating' ? 'Finding location...' : 'Capture GPS location'}</button>}{gpsMessage && <div className={gpsStatus === 'error' ? 'alert-error' : 'info-note'} role={gpsStatus === 'error' ? 'alert' : 'status'}>{gpsMessage}</div>}<div className="directory-coordinates">{['latitude', 'longitude'].map(k => <label className="field-label" key={k}>{k === 'latitude' ? 'Latitude' : 'Longitude'}<input type="number" step="any" min={k === 'latitude' ? -90 : -180} max={k === 'latitude' ? 90 : 180} readOnly={!editable} required={role === 'sales' && !selected._id} value={selected.location?.[k] ?? ''} onChange={e => { setGpsStatus('captured'); setGpsMessage('Coordinates changed. Save customer details to keep them.'); setSelected({ ...selected, location: { ...selected.location, [k]: e.target.value === '' ? undefined : Number(e.target.value) } }); }} /></label>)}</div>{editable && <small className="muted">GPS uses this device's current position. Capture it at the customer site, or enter the customer's coordinates manually.</small>}</section>{selected.recordType === 'registered' ? field('email', 'Email', 'email') : <>{field('competitorBrands', 'Competitor equipment / brands')}<p>Grade {selected.grade} · Credit {selected.creditDays} days · Limit ₹{selected.creditLimit}</p>{admin && <><label className="field-label">Grade<select value={selected.grade} onChange={e => setSelected({ ...selected, grade: e.target.value })}>{['A', 'B', 'C'].map(g => <option key={g}>{g}</option>)}</select></label>{field('creditDays', 'Credit days', 'number')}{field('creditLimit', 'Credit limit (INR)', 'number')}</>}</>}<div className="directory-save-feedback" ref={saveFeedback}>{error && <div className="alert-error" role="alert">{error}</div>}{notice && <div className="info-note" role="status">{notice}</div>}</div>{editable && <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save customer details'}</button>}</fieldset></form>
    {admin && selected._id && <section className="customer-history"><h3>Customer edit history</h3>{history.length ? history.map((h, n) => <article key={n}><b>{h.actorName || 'Admin / sales user'}</b><small>{new Date(h.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</small><dl>{Object.entries(h.changes || {}).map(([key, change]) => <div key={key}><dt>{key}</dt><dd><del>{display(change.before)}</del><span>→ {display(change.after)}</span></dd></div>)}</dl></article>) : <p>No recorded edits yet.</p>}</section>}</>}</section></div></section>;
}
