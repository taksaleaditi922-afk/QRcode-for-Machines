import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { downloadFile, request } from './api.js';
import './customer-import.css';
export default function CustomerImport({ onImported }) {
  const [open, setOpen] = useState(false); const [file, setFile] = useState(null); const [preview, setPreview] = useState(null); const [result, setResult] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const input = useRef(null);
  async function download(format) { setError(''); try { await downloadFile('/field/customers/import/template?format=' + format, 'customer-import-template.' + format); } catch (e) { setError(e.message); setOpen(true); } }
  async function submit(commit = false) {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const body = new FormData(); body.append('file', file);
      const data = await request('/field/customers/import?preview=' + !commit, { method: 'POST', body, signal: AbortSignal.timeout(120000) });
      if (commit) { setResult(data); setPreview(null); setFile(null); if (input.current) input.current.value = ''; onImported(); } else { setPreview(data); setResult(null); }
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const issues = result?.issues || preview?.issues || [];
  return <section className="customer-import"><div className="customer-import-toolbar"><button type="button" className="button button-outline button-sm" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="customer-import-panel"><Upload size={16} /> Import customers</button></div>
    {open && <div id="customer-import-panel" className="panel customer-import-panel"><span className="eyebrow">BULK UPLOAD</span><h2>Import customers</h2><p>CSV or Excel (.xlsx), up to 500 rows and 5 MB. Required columns: <b>name, mobile, address</b>. Imported contacts are shared with your team.</p><p className="muted">Keep template headers unchanged. Add latitude and longitude together for Nearby customers. Matches on any two of company name, owner name, contact number and PIN code are flagged and skipped. Existing customer details stay unchanged.</p><div className="customer-import-toolbar"><button type="button" className="button button-outline button-sm" onClick={() => download('xlsx')}>Download Excel template</button><button type="button" className="button button-outline button-sm" onClick={() => download('csv')}>Download CSV template</button></div><label className="field-label">Customer file<input ref={input} type="file" accept=".csv,.xlsx" disabled={busy} onChange={e => { setFile(e.target.files?.[0] || null); setPreview(null); setResult(null); setError(''); }} /></label><div className="customer-import-toolbar"><button type="button" className="button button-outline button-sm" disabled={!file || busy} onClick={() => submit()}>{busy ? 'Processing…' : 'Preview file'}</button>{preview?.validCount > 0 && <button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => submit(true)}>Import {preview.validCount} customers</button>}</div>
    {error && <div className="alert-error" role="alert">{error}</div>}{result && <p className="info-note" role="status">Imported {result.importedCount} customers. Skipped {result.skippedCount} rows.</p>}{preview && <><p role="status"><b>{preview.validCount} valid customers</b> · {preview.skippedCount} rows will be skipped. Showing the first 10 valid rows.</p>{preview.preview.length > 0 && <div className="table-scroll"><table><thead><tr><th>Row</th><th>Name</th><th>Mobile</th><th>Address</th></tr></thead><tbody>{preview.preview.map(row => <tr key={row.row}><td>{row.row}</td><td>{row.name}</td><td>{row.mobile}</td><td>{row.address}</td></tr>)}</tbody></table></div>}</>}{issues.length > 0 && <details className="customer-import-issues" open><summary>{issues.length} skipped rows</summary><ul>{issues.map(issue => <li key={issue.row}><b>Row {issue.row}:</b> {issue.message}</li>)}</ul></details>}</div>}
  </section>;
}
