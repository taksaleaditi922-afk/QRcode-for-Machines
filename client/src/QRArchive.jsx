import { useEffect, useState } from 'react';
import { FileText, RefreshCw, Search, Trash2 } from 'lucide-react';
import { request } from './api.js';
import './qr-archive.css';

export default function QRArchive({ token, canDelete = false }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState({});
  const [expanded, setExpanded] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [engineers, setEngineers] = useState([]);
  const [assignmentSelection, setAssignmentSelection] = useState({});
  const [assignmentBusy, setAssignmentBusy] = useState('');
  const [revision, setRevision] = useState(0);
  const selectedItems = Object.values(selected);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ page: String(page), limit: '20', search });
    request(`/sales/qr-archive?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal
    }).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [page, search, token, revision]);

  useEffect(() => {
    if (!canDelete) return undefined;
    const controller = new AbortController();
    request('/engineers', {
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal
    }).then(result => {
      if (!controller.signal.aborted) setEngineers(result.items.filter(engineer => engineer.active));
    }).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [canDelete, token]);

  function toggle(item) {
    if (!selected[item._id] && selectedItems.length >= 500) {
      setError('Select no more than 500 QR codes per download.');
      return;
    }
    setSelected(current => {
      const next = { ...current };
      if (next[item._id]) delete next[item._id];
      else next[item._id] = item;
      return next;
    });
  }

  async function download(path, fallback) {
    if (!selectedItems.length) return;
    setBusy(true);
    setError('');
    try {
      const ids = selectedItems.map(item => item._id).join(',');
      const response = await request(`${path}?ids=${encodeURIComponent(ids)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') || '';
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] || fallback;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (!window.confirm(`Remove QR code ${item.machineCode} from the archive? Its machine and order records will be retained.`)) return;
    setBusy(true);
    setError('');
    try {
      await request(`/sales/qr-archive/${item._id}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + token }
      });
      setSelected(current => {
        const next = { ...current };
        delete next[item._id];
        return next;
      });
      if (data?.items.length === 1 && page > 1) setPage(current => current - 1);
      else setRevision(value => value + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function assign(item) {
    const engineer = assignmentSelection[item._id] || item.assignment?.engineer?._id;
    if (!item.assignment?.orderId || !engineer) {
      setError('Select an active engineer for this installation.');
      return;
    }
    setAssignmentBusy(item._id);
    setError('');
    setMessage('');
    try {
      await request(`/sales/qr-archive/${item._id}/assign`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: JSON.stringify({ engineer })
      });
      setAssignmentSelection(current => {
        const next = { ...current };
        delete next[item._id];
        return next;
      });
      setMessage(`${item.machineCode} assigned. The engineer has been notified.`);
      setRevision(value => value + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setAssignmentBusy('');
    }
  }

  function searchSubmit(event) {
    event.preventDefault();
    setPage(1);
    setRevision(value => value + 1);
  }

  return <section className="qr-archive">
    <div className="sales-register-heading"><div><span className="eyebrow">PERSISTENT MACHINE CODES</span><h2>QR Archive</h2></div><span className="sales-item-count">{data?.total ?? 0} QR codes</span></div>
    <p className="muted">Search by QR number, customer, phone or quotation number. QR records remain linked to their customer and quotation.</p>
    <form className="qr-archive-search" onSubmit={searchSubmit}>
      <label className="field-label">Search archive<input maxLength="100" value={search} onChange={event => setSearch(event.target.value)} placeholder="QR number, customer, phone, quotation" /></label>
      <button className="button button-primary" type="submit"><Search size={16} /> Search</button>
    </form>
    <div className="qr-archive-actions">
      <span>{selectedItems.length} selected</span>
      <button type="button" className="button button-outline" disabled={!selectedItems.length || busy} onClick={() => download('/machines/qr.pdf', 'machine-qr-sticker-sheet.pdf')}><FileText size={16} /> Download PDF</button>
      <button type="button" className="button button-outline" disabled={busy} onClick={() => { setSelected({}); setRevision(value => value + 1); }}><RefreshCw size={16} /> Refresh</button>
    </div>
    {error && <div className="alert-error" role="alert">{error}</div>}
    {message && <div className="info-note" role="status">{message}</div>}
    {loading && <p role="status">Loading QR archive…</p>}
    {!loading && data?.items.length === 0 && <p className="muted">No QR codes match this search.</p>}
    <div className="qr-archive-list">{data?.items.map(item => <article className="qr-archive-card" key={item._id}>
      <label><input type="checkbox" checked={Boolean(selected[item._id])} onChange={() => toggle(item)} /> Select</label>
      <button type="button" className="qr-archive-details" onClick={() => setExpanded(current => current === item._id ? '' : item._id)}>
        <img src={item.qrImage} alt={`QR code ${item.machineCode}`} />
        <span><b>{item.machineCode}</b><small>{item.customer?.name || 'Customer not linked'}</small><small>{item.quotationNumber || 'No quotation number'} · {item.status}</small>{item.assignment && <small>Installation: {item.assignment.status}{item.assignment.engineer?.name ? ` · ${item.assignment.engineer.name}` : ''}</small>}</span>
      </button>
      <a className="button button-outline button-sm" href={item.qrImage} download={`${item.machineCode}.png`}>Download PNG</a>
      {canDelete && item.assignment?.orderId && item.assignment.status !== 'Installed' && <div className="qr-archive-assignment">
        <label className="field-label">Assigned engineer
          <select value={assignmentSelection[item._id] || item.assignment.engineer?._id || ''} disabled={assignmentBusy === item._id} onChange={event => setAssignmentSelection(current => ({ ...current, [item._id]: event.target.value }))}>
            <option value="">Select an engineer</option>
            {engineers.map(engineer => <option key={engineer._id} value={engineer._id}>{engineer.name} · {engineer.mobile}</option>)}
          </select>
        </label>
        <button type="button" className="button button-outline button-sm" disabled={assignmentBusy === item._id || !engineers.length} onClick={() => assign(item)}>{assignmentBusy === item._id ? 'Updating…' : item.assignment.engineer ? 'Update assignment' : 'Assign engineer'}</button>
      </div>}
      {canDelete && <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => remove(item)}><Trash2 size={14} /> Delete</button>}
      {expanded === item._id && <div className="qr-archive-expanded"><b>Customer details</b><span>{item.customer?.name || '—'} · {item.customer?.mobile || '—'}</span><b>Quotation</b><span>{item.quotationNumber || '—'}</span><b>Created</b><span>{new Date(item.createdAt).toLocaleString('en-IN')}</span><a href={item.qrUrl} target="_blank" rel="noreferrer">Open linked customer details</a></div>}
    </article>)}</div>
    {data?.pages > 1 && <div className="qr-archive-pagination"><button className="button button-outline" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)}>Previous</button><span>Page {page} of {data.pages}</span><button className="button button-outline" disabled={page >= data.pages || loading} onClick={() => setPage(current => current + 1)}>Next</button></div>}
  </section>;
}
