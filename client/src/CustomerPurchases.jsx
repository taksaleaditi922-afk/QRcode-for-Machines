import { useEffect, useState } from 'react';
import { request } from './api.js';

const initialPurchase = () => ({ product: '', purchaseDate: new Date().toISOString().slice(0, 10), quantity: 1, serialNumber: '', modelNumber: '', installationDate: '' });
const date = value => value ? new Date(value).toLocaleDateString('en-IN') : '—';

export default function CustomerPurchases({ customer, token, onSaved }) {
  const [products, setProducts] = useState([]);
  const [purchase, setPurchase] = useState(initialPurchase);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const call = (path, options = {}) => request(path, { ...options, headers: { Authorization: 'Bearer ' + token } });

  useEffect(() => {
    if (!open || products.length) return;
    const controller = new AbortController();
    setLoading(true);
    call('/sales/products', { signal: controller.signal }).then(data => setProducts(data.items)).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open, token]);

  async function save(e) {
    e.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      const saved = await call(`/sales/customers/${customer._id}/purchases${editing ? '/' + editing : ''}`, {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...purchase, quantity: Number(purchase.quantity), installationDate: purchase.installationDate || null })
      });
      onSaved(saved);
      setPurchase(initialPurchase());
      setEditing(null);
      setOpen(false);
      setMessage(editing ? 'Purchase dates updated.' : 'Past purchase mapped. No quotation, invoice, or revenue was created.');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return <section className="panel customer-purchases">
    <div className="field-section-heading"><div><h2>Purchase history</h2><p>Mapping a past purchase does not generate a QR code or create a quotation, invoice, or revenue. QR codes are created for future purchases after quotation approval.</p></div><button type="button" className="button button-outline" disabled={busy} onClick={() => { setOpen(value => !value); setEditing(null); setPurchase(initialPurchase()); setError(''); }}>{open ? 'Close' : 'Map purchased products'}</button></div>
    {error && <div className="alert-error" role="alert">{error}</div>}
    {message && <div className="info-note" role="status">{message}</div>}
    {(customer.purchaseHistory || []).map(item => <article className="customer-purchase-row" key={item._id || `${item.product}-${item.purchaseDate}`}>
      <b>{item.productName} · Qty {item.quantity}</b>
      <span>{date(item.purchaseDate)}{item.serialNumber ? ` · S/N ${item.serialNumber}` : ''}{item.modelNumber ? ` · Model ${item.modelNumber}` : ''}</span>
      <small>{item.warrantyExpiryDate ? 'Warranty expiry ' + date(item.warrantyExpiryDate) : 'Warranty dates pending'} {item.warrantyStatus && ' · ' + item.warrantyStatus} {item.warrantyDaysRemaining != null && ' · ' + item.warrantyDaysRemaining + ' days remaining'}</small>
      <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => { setEditing(item._id); setPurchase({ ...initialPurchase(), purchaseDate: item.purchaseDate?.slice(0, 10) || '', installationDate: item.installationDate?.slice(0, 10) || '' }); setOpen(true); }}>Edit dates</button>
    </article>)}
    {!customer.purchaseHistory?.length && <p className="muted">No past purchases have been mapped.</p>}
    {open && <form className="form-stack customer-purchase-form" onSubmit={save}>
      {loading && <p role="status">Loading catalogue products…</p>}
      <label hidden={Boolean(editing)} className="field-label">Catalogue product<select disabled={Boolean(editing)} required={!editing} value={purchase.product} onChange={e => setPurchase({ ...purchase, product: e.target.value })}><option value="">Select a product</option>{products.filter(item => item.itemType !== 'service').map(item => <option key={item._id} value={item._id}>{item.name}{item.model ? ` · ${item.model}` : ''}</option>)}</select></label>
      <div className="field-grid"><label className="field-label">Purchase date<input required type="date" value={purchase.purchaseDate} onChange={e => setPurchase({ ...purchase, purchaseDate: e.target.value })} /></label><label hidden={Boolean(editing)} className="field-label">Quantity<input disabled={Boolean(editing)} required={!editing} type="number" min="1" max="100000" step="1" value={purchase.quantity} onChange={e => setPurchase({ ...purchase, quantity: e.target.value })} /></label></div>
      <div className="field-grid" hidden={Boolean(editing)}><label className="field-label">Serial number <span className="optional">OPTIONAL</span><input maxLength="200" value={purchase.serialNumber} onChange={e => setPurchase({ ...purchase, serialNumber: e.target.value })} /></label><label className="field-label">Model number <span className="optional">OPTIONAL</span><input maxLength="200" value={purchase.modelNumber} onChange={e => setPurchase({ ...purchase, modelNumber: e.target.value })} /></label></div>
      <label className="field-label">Installation date<input type="date" value={purchase.installationDate} onChange={e => setPurchase({ ...purchase, installationDate: e.target.value })} /></label>
      <button className="button button-primary" disabled={busy || loading}>{busy ? 'Saving…' : 'Save purchase history'}</button>
    </form>}
  </section>;
}
