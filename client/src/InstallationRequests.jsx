import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Paper } from '@mui/material';
import { request } from './api.js';
import { createRequestId } from './request-id.js';

export function NewInstallationRequest({ location, gpsError, locating, onGps }) {
  const requestId = useRef(null);
  const nextRow = useRef(1);
  const [rows, setRows] = useState([0]);
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [address, setAddress] = useState('');
  const [locationMessage, setLocationMessage] = useState('');

  useEffect(() => {
    if (!location) return;
    const controller = new AbortController();
    setLocationMessage('GPS captured. Looking up the address…');
    const params = new URLSearchParams({ latitude: location.latitude, longitude: location.longitude });
    request('/installation-requests/location?' + params, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setAddress(current => current || result.address);
      setLocationMessage('GPS captured. Check the installation address and add any missing details.');
    }).catch(() => {
      if (!controller.signal.aborted) setLocationMessage('GPS captured. Enter the installation address manually.');
    });
    return () => controller.abort();
  }, [location]);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, value.trim()]));
    if (values.customerName.length < 2 || values.address.length < 5 || !/^\d{10,15}$/.test(values.mobile.replace(/\D/g, ''))) {
      setError('Enter your name, a valid contact number, the machine name and the installation address.');
      return;
    }
    const lines = rows.map(id => ({
      productType: values['productType-' + id],
      quantity: Number(values['quantity-' + id]),
      model: values['model-' + id],
      serialNumber: values['serialNumber-' + id]
    }));
    if (lines.some(line => line.productType.length < 2 || (line.quantity > 1 && line.serialNumber)) || lines.reduce((sum, line) => sum + line.quantity, 0) > 25) {
      setError('Enter a machine name for each row and up to 25 machines total. Add a serial number only on a row with quantity 1.');
      return;
    }
    const { customerName, mobile, address, invoiceNumber } = values;
    requestId.current ||= createRequestId();
    setBusy(true); setError('');
    try {
      const data = await request('/installation-requests', { method: 'POST', body: JSON.stringify({ customerName, mobile, address, invoiceNumber, lines, location: location ? { latitude: location.latitude, longitude: location.longitude } : undefined, requestId: requestId.current }) });
      setReference(data.reference);
    } catch (exception) { setError(exception.message); }
    finally { setBusy(false); }
  }

  return <Paper elevation={0} className="cp-request-form">
    <h2>New Installation</h2>
    {reference ? <Alert severity="success">Installation request submitted. Our team will contact you to arrange the installation. Your reference is <strong>{reference}</strong>.</Alert> : <>
      <p className="muted">Tell us which machines to install and where to reach you.</p>
      <form className="form-stack compact" onSubmit={submit}>
        <div className="field-grid">
          <label className="field-label">Your name<input name="customerName" autoComplete="name" autoCapitalize="words" required minLength={2} maxLength={160} /></label>
          <label className="field-label">Contact number<input name="mobile" autoComplete="tel" type="tel" required maxLength={20} /></label>
        </div>
        {rows.map(id => <fieldset key={id} className="service-product-picker">
          <legend>Machine type</legend>
          <div className="field-grid">
            <label className="field-label">Machine name<input name={'productType-' + id} required minLength={2} maxLength={180} placeholder="e.g. Wheel aligner" /></label>
            <label className="field-label">Quantity<input name={'quantity-' + id} type="number" min={1} max={25} step={1} defaultValue={1} required /></label>
          </div>
          <details><summary>Model or serial number (optional)</summary>
            <div className="field-grid">
              <label className="field-label">Model<input name={'model-' + id} maxLength={120} /></label>
              <label className="field-label">Serial number (for quantity 1)<input name={'serialNumber-' + id} maxLength={120} /></label>
            </div>
          </details>
          {rows.length > 1 && <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => setRows(current => current.filter(row => row !== id))}>Remove machine type</button>}
        </fieldset>)}
        {rows.length < 10 && <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => { const id = nextRow.current++; setRows(current => [...current, id]); }}>+ Add machine type</button>}
        <label className="field-label">Installation address<textarea name="address" autoComplete="street-address" rows={3} required minLength={5} maxLength={1000} value={address} onChange={event => setAddress(event.target.value)} /></label>
        <div>
          <Button type="button" variant="outlined" size="small" disabled={busy || locating} onClick={onGps}>{locating ? 'Getting location…' : 'Use GPS location'}</Button>
          {(gpsError || locationMessage) && <p className="muted" role="status">{gpsError || locationMessage}</p>}
        </div>
        <label className="field-label">Invoice number (optional)<input name="invoiceNumber" maxLength={100} /></label>
        {error && <Alert severity="error">{error}</Alert>}
        <Button type="submit" variant="contained" disabled={busy}>{busy ? 'Submitting…' : 'Submit installation request'}</Button>
      </form>
    </>}
  </Paper>;
}

function InstallationRequestCard({ item, engineers, onAssign }) {
  const [engineer, setEngineer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const total = item.lines.reduce((sum, line) => sum + line.quantity, 0);
  const assigned = item.units.length;
  const installed = item.units.filter(unit => unit.status !== 'generated').length;
  const assignedEngineer = item.units[0]?.assignedEngineer;
  const status = installed === total ? 'Installed' : !assigned ? 'Awaiting assignment' : assigned < total ? 'Partially assigned' : installed || item.units.some(unit => unit.installationStatus === 'In progress') ? 'In progress' : 'Assigned';

  async function assign(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await onAssign(item._id, assignedEngineer?._id || engineer); }
    catch (exception) { setError(exception.message); }
    finally { setBusy(false); }
  }

  return <article className="panel">
    <div className="field-section-heading"><div><h3>{item.lines.length === 1 ? item.lines[0].productType : total + ' machines'}</h3><small className="muted">{item.reference}</small></div><span className="role-pill">{status}</span></div>
    <p><strong>{item.customerName}</strong> · <a href={'tel:' + item.mobile}>{item.mobile}</a></p>
    <p>{item.address}</p>
    {item.location?.latitude != null && item.location?.longitude != null && <a href={'https://www.google.com/maps?q=' + item.location.latitude + ',' + item.location.longitude} target="_blank" rel="noreferrer">View GPS location</a>}
    <ul>{item.lines.map((line, index) => <li key={index}>{line.productType}{line.model ? ' · ' + line.model : ''} · Quantity {line.quantity}{line.serialNumber ? ' · Serial ' + line.serialNumber : ''}</li>)}</ul>
    {item.invoiceNumber && <p className="muted">Invoice {item.invoiceNumber}</p>}
    <small className="muted">Received {new Date(item.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</small>
    {assigned > 0 && <><p><strong>Engineer</strong> {assignedEngineer?.name || 'Unavailable'} · {installed} of {total} installed</p><details><summary>Machine codes</summary><ul>{item.units.map(unit => <li key={unit._id}>{unit.machineCode}</li>)}</ul></details></>}
    {assigned < total && (
      <form className="order-assignment" onSubmit={assign}>
        <label className="field-label">Installation engineer
          <div className="order-assignment-controls">
            <select required value={assignedEngineer?._id || engineer} onChange={event => setEngineer(event.target.value)} disabled={busy || Boolean(assignedEngineer) || !engineers.length}>
              <option value="">{engineers.length ? 'Choose engineer' : 'No active engineers'}</option>
              {engineers.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
            </select>
            <button className="button button-primary button-sm" disabled={(!engineer && !assignedEngineer) || busy}>{busy ? 'Assigning…' : 'Assign engineer'}</button>
          </div>
        </label>
        {error && <Alert severity="error">{error}</Alert>}
      </form>
    )}
  </article>;
}

export function InstallationRequestsAdmin() {
  const [data, setData] = useState(null);
  const [engineers, setEngineers] = useState([]);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    Promise.all([
      request('/admin/installation-requests?page=' + page, { signal: controller.signal }),
      request('/engineers', { signal: controller.signal })
    ]).then(([result, staff]) => {
      if (!controller.signal.aborted) {
        setData(result);
        setEngineers(staff.items.filter(person => person.active));
      }
    }).catch(exception => { if (!controller.signal.aborted) setError(exception.message); });
    return () => controller.abort();
  }, [page, revision]);

  async function assign(id, engineerId) {
    const saved = await request('/admin/installation-requests/' + id + '/assign', { method: 'POST', body: JSON.stringify({ engineerId }) });
    setNotice(saved.assignedCount + ' machine(s) assigned. They are now in the engineer’s installation queue.');
    setRevision(value => value + 1);
  }

  return <section className="form-stack">
    <div className="field-section-heading"><div><h2>Customer installation requests</h2><p className="muted">Assign an engineer to a machine submitted through the customer portal.</p></div><button type="button" className="button button-outline button-sm" onClick={() => setRevision(value => value + 1)}>Refresh</button></div>
    {error && <Alert severity="error">{error}</Alert>}
    {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
    {!data && !error && <p role="status">Loading installation requests…</p>}
    {data && !data.total && <p className="muted">No customer installation requests yet.</p>}
    {data?.items.map(item => <InstallationRequestCard key={item._id} item={item} engineers={engineers} onAssign={assign} />)}
    {data && data.total > 25 && <div className="field-section-heading">
      <button type="button" className="button button-outline button-sm" disabled={page === 1} onClick={() => { setData(null); setPage(page - 1); }}>Previous</button>
      <span>Page {page}</span>
      <button type="button" className="button button-outline button-sm" disabled={page * 25 >= data.total} onClick={() => { setData(null); setPage(page + 1); }}>Next</button>
    </div>}
  </section>;
}
