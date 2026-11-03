import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { downloadFile, request } from './api.js';
import './customer-import.css';
export default function ProductImport({ onImported }) {
  const [open, setOpen] = useState(false); const [file, setFile] = useState(null); const [preview, setPreview] = useState(null); const [result, setResult] = useState(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const input = useRef(null);
  async function download(format) { setError(''); try { await downloadFile('/sales/products/import/template?format=' + format, 'product-import-template.' + format); } catch (e) { setError(e.message); setOpen(true); } }
  async function submit(commit = false) {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const body = new FormData(); body.append('file', file);
      const data = await request('/sales/products/import?preview=' + !commit, { method: 'POST', body, signal: AbortSignal.timeout(120000) });
      if (commit) { setResult(data); setPreview(null); setFile(null); if (input.current) input.current.value = ''; onImported(); } else { setPreview(data); setResult(null); }
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const issues = result?.issues || preview?.issues || [];
  return <section className="customer-import"><div className="customer-import-toolbar"><button type="button" className="button button-outline button-sm" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="customer-import-panel"><Upload size={16} /> Import products</button></div>
    {open && <div id="customer-import-panel" className="panel customer-import-panel"><span className="eyebrow">BULK UPLOAD</span><h2>Import products</h2><p>CSV or Excel (.xlsx), up to 500 rows and 5 MB. Required columns: <b>name, price, stock</b>. Imported products are added to the quotation catalogue.</p><p className="muted">Keep template headers unchanged. Price is in INR; stock is a whole number. Tax defaults to 18%. Existing products with the same name, make and model are skipped.</p><div className="customer-import-toolbar"><button type="button" className="button button-outline button-sm" onClick={() => download('xlsx')}>Download Excel template</button><button type="button" className="button button-outline button-sm" onClick={() => download('csv')}>Download CSV template</button></div><label className="field-label">Product file<input ref={input} type="file" accept=".csv,.xlsx" disabled={busy} onChange={e => { setFile(e.target.files?.[0] || null); setPreview(null); setResult(null); setError(''); }} /></label><div className="customer-import-toolbar"><button type="button" className="button button-outline button-sm" disabled={!file || busy} onClick={() => submit()}>{busy ? 'Processing…' : 'Preview file'}</button>{preview?.validCount > 0 && <button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => submit(true)}>Import {preview.validCount} products</button>}</div>
    {error && <div className="alert-error" role="alert">{error}</div>}{result && <p className="info-note" role="status">Imported {result.importedCount} products. Skipped {result.skippedCount} rows.</p>}{preview && <><p role="status"><b>{preview.validCount} valid products</b> · {preview.skippedCount} rows will be skipped. Showing the first 10 valid rows.</p>{preview.preview.length > 0 && <div className="table-scroll"><table><thead><tr><th>Row</th><th>Name</th><th>Make / Model</th><th>Price / Stock</th></tr></thead><tbody>{preview.preview.map(row => <tr key={row.row}><td>{row.row}</td><td>{row.name}</td><td>{row.make} / {row.model}</td><td>?{row.price} / {row.stock}</td></tr>)}</tbody></table></div>}</>}{issues.length > 0 && <details className="customer-import-issues" open><summary>{issues.length} skipped rows</summary><ul>{issues.map(issue => <li key={issue.row}><b>Row {issue.row}:</b> {issue.message}</li>)}</ul></details>}</div>}
  </section>;
}
