import { useEffect, useRef, useState } from 'react';
import { Alert, Snackbar } from '@mui/material';
import { downloadFile, request, uploadImage } from './api.js';
import './sales-payments.css';
import PaymentHistory, { PendingPaymentFollowup } from './PaymentHistory.jsx';
const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((n || 0) / 100);
const initialSale = () => ({ requestId: crypto.randomUUID(), customerId: '', customerType: 'crm', salespersonId: '', productId: '', totalAmount: '' });
const initialPayment = () => ({ requestId: crypto.randomUUID(), amount: '', method: 'cash', reference: '' });
let checkoutPromise;
async function openCheckout(options, onPaid) {
  if (!window.Razorpay) {
    checkoutPromise ||= new Promise((resolve, reject) => { const script = document.createElement('script'); script.src = 'https://checkout.razorpay.com/v1/checkout.js'; script.onload = resolve; script.onerror = () => { checkoutPromise = null; reject(new Error('Could not load Razorpay Checkout.')); }; document.head.append(script); });
    await checkoutPromise;
  }
  new window.Razorpay({ ...options, handler: onPaid }).open();
}
export function PaymentRevenue({ token, admin = false, compact = false }) {
  const [data, setData] = useState(null); const [error, setError] = useState(''); const [dates, setDates] = useState({ from: '', to: '' }); const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setError(''); setData(null);
    const params = new URLSearchParams(Object.entries(dates).filter(([, v]) => v));
    request(`/${admin ? 'admin' : 'me'}/revenue?${params}`, { signal: controller.signal, headers: { Authorization: `Bearer ${token}` } }).then(result => { if (!controller.signal.aborted) setData(result); }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [token, admin, dates, revision]);
  return <section className="panel payment-revenue"><div className="field-section-heading"><div><span className="eyebrow">CONFIRMED PAYMENTS</span><h2>{admin ? 'Revenue by sale owner' : 'My payment revenue'}</h2></div><button className="button button-outline button-sm" onClick={() => setRevision(n => n + 1)}>Refresh</button></div><div className="payment-date-filter">{['from', 'to'].map(key => <label className="field-label" key={key}>{key === 'from' ? 'From' : 'To'}<input type="date" value={dates[key]} onChange={e => setDates({ ...dates, [key]: e.target.value })} /></label>)}</div>{error && <div role="alert" className="alert-error">{error}</div>}{!data && !error && <p role="status">Loading payment revenue…</p>}{data && <><div className="payment-metrics">{[['Net revenue', 'netRevenue'], ['Confirmed receipts', 'confirmed'], ['Pending payments', 'pending'], ['Refunds', 'refunds']].map(([label, key]) => <div key={key}><small>{label}</small><b>{money(data.totals[key])}</b></div>)}</div>{admin && <div className="table-scroll"><table><thead><tr><th>Sale owner</th><th>Confirmed</th><th>Pending</th><th>Refunds</th><th>Net revenue</th></tr></thead><tbody>{data.rows.map(row => <tr key={row.salespersonId}><td>{row.name}</td><td>{money(row.confirmed)}</td><td>{money(row.pending)}</td><td>{money(row.refunds)}</td><td><b>{money(row.netRevenue)}</b></td></tr>)}</tbody></table>{!data.rows.length && <p>No payments in this period.</p>}</div>}<p className="muted">Net revenue = confirmed receipts minus refunds. Pending receipts use their recorded date; refunds use their refund date. Dates use Indian Standard Time.{compact ? ' Manage payments inside Sales.' : ''}</p></>}</section>;
}
export default function SalesPayments({ token, admin = false }) {
  const [creatingSale, setCreatingSale] = useState(false); const createSaleForm = useRef(null); const createSaleTrigger = useRef(null);
  useEffect(() => { if (creatingSale) { createSaleForm.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); createSaleForm.current?.querySelector('select,input')?.focus({ preventScroll: true }); } }, [creatingSale]);
  const closeSaleForm = () => { setCreatingSale(false); createSaleTrigger.current?.focus(); };
  const [options, setOptions] = useState({ customers: [], products: [], staff: [], onlineAvailable: false }); const [sales, setSales] = useState([]); const [salesTotal, setSalesTotal] = useState(0); const [selected, setSelected] = useState(null); const [payments, setPayments] = useState([]);
  const [sale, setSale] = useState(initialSale); const [payment, setPayment] = useState(initialPayment); const [busy, setBusy] = useState(false); const [exportingSales, setExportingSales] = useState(false); const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [revision, setRevision] = useState(0); const [proofPreview, setProofPreview] = useState('');
  useEffect(() => () => { if (proofPreview) URL.revokeObjectURL(proofPreview); }, [proofPreview]);
  const [paymentNotice, setPaymentNotice] = useState('');
  const selectedId = useRef(selected); selectedId.current = selected;
  const call = (path, init = {}) => request(path, { ...init, headers: { Authorization: `Bearer ${token}` } });
  async function load() { const [a, b] = await Promise.all([call('/payment-options'), call('/sales')]); setOptions(a); setSales(b.items); setSalesTotal(b.total ?? b.items.length); }
  async function details(id) { const result = await call(`/sales/${id}/payments`); if (selectedId.current === id) setPayments(result.items); }
  useEffect(() => { load().catch(e => setError(e.message)); }, [token]);
  useEffect(() => { setPayments([]); setPayment(initialPayment()); setProofPreview(''); if (selected) details(selected).catch(e => setError(e.message)); }, [selected]);
  async function chooseProof(file) {
    setError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { setProofPreview(''); setPayment(current => ({ ...current, proofUrl: undefined })); setError('Choose a JPG, PNG, or WebP payment proof up to 5 MB.'); return; }
    setProofPreview(URL.createObjectURL(file)); setBusy(true);
    try { const proof = await uploadImage(file, token); setPayment(current => ({ ...current, proofUrl: proof.url })); }
    catch (e) { setProofPreview(''); setPayment(current => ({ ...current, proofUrl: undefined })); setError(e.message); }
    finally { setBusy(false); }
  }
  async function run(fn) { setBusy(true); setMessage(''); setError(''); try { await fn(); await load(); if (selectedId.current) await details(selectedId.current); setRevision(n => n + 1); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  function closePayment() {
    selectedId.current = null;
    setSelected(null);
  }
  function completePayment(notice) {
    closePayment();
    setPaymentNotice(notice);
  }
  function checkoutPaid() {
    completePayment('Payment submitted. Awaiting provider verification and admin approval.');
    load().then(() => setRevision(value => value + 1)).catch(error => setError(error.message));
  }
  function submitPayment(event) {
    event.preventDefault();
    if (payment.method === 'UPI' && (!payment.reference.trim() || !payment.proofUrl)) {
      setError('UPI payments require a reference / UTR number and proof image.');
      return;
    }
    run(async () => {
      const result = await call(`/sales/${selected}/payments`, { method: 'POST', body: JSON.stringify({ ...payment, amount: Number(payment.amount) }) });
      if (result.checkout) await openCheckout(result.checkout, checkoutPaid);
      else completePayment(result.payment?.status === 'confirmed' ? 'Payment recorded.' : 'Payment recorded. Awaiting admin approval.');
    });
  }
  async function exportSales() { setExportingSales(true); setError(''); try { await downloadFile('/sales/export.xlsx', 'sales-ledger.xlsx'); } catch (e) { setError(e.message); } finally { setExportingSales(false); } }
  const chosen = sales.find(s => s._id === selected);
  return <section className="sales-payments"><div className="payment-page-heading"><div className="staff-welcome"><span className="eyebrow">SALES & PAYMENTS</span><h1>{admin ? 'Payment ledger' : 'My sales & payments'}</h1><p>Track customer balances, payment approvals and refunds.</p></div><button ref={createSaleTrigger} type="button" className="button button-primary button-sm payment-create-trigger" aria-expanded={creatingSale} aria-controls="create-sale-form" disabled={busy} onClick={() => creatingSale ? closeSaleForm() : setCreatingSale(true)}>{creatingSale ? 'Close form' : '+ Create sale'}</button></div><Snackbar open={Boolean(paymentNotice)} autoHideDuration={4000} onClose={(_, reason) => { if (reason !== 'clickaway') setPaymentNotice(''); }}><Alert severity="success" variant="filled" onClose={() => setPaymentNotice('')}>{paymentNotice}</Alert></Snackbar><PaymentRevenue key={revision} token={token} admin={admin} />{error && <div className="alert-error" role="alert">{error}</div>}{message && <div className="info-note" role="status">{message}</div>}

    {creatingSale && <section id="create-sale-form" ref={createSaleForm} className="panel payment-create" aria-labelledby="create-sale-heading"><h2 id="create-sale-heading">Create a sale</h2><form className="form-stack" onSubmit={e => { e.preventDefault(); run(async () => { await call('/sales', { method: 'POST', body: JSON.stringify({ ...sale, salespersonId: sale.salespersonId || undefined, totalAmount: Number(sale.totalAmount) }) }); setSale(initialSale()); closeSaleForm(); setMessage('Sale recorded. Revenue remains zero until payment is confirmed.'); }); }}>{admin && <label className="field-label">Sale owner<select required value={sale.salespersonId} onChange={e => setSale({ ...sale, salespersonId: e.target.value })}><option value="">Select an admin or salesperson</option>{[['admin', 'Administrators'], ['sales', 'Salespeople']].map(([role, label]) => {
      const people = options.staff.filter(person => (person.role || 'sales') === role);
      return people.length > 0 && <optgroup key={role} label={label}>{people.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}</optgroup>;
    })}</select></label>}<label className="field-label">Customer<select required value={sale.customerId ? `${sale.customerType || 'crm'}:${sale.customerId}` : ''} onChange={e => { const [customerType, customerId] = e.target.value.split(':'); setSale({ ...sale, customerId: customerId || '', customerType: customerType || 'crm' }); }}><option value="">Select customer</option>{options.customers.map(c => <option key={`${c.recordType || 'crm'}:${c._id}`} value={`${c.recordType || 'crm'}:${c._id}`}>{c.name} · {c.mobile}</option>)}</select></label><label className="field-label">Product<select required value={sale.productId} onChange={e => setSale({ ...sale, productId: e.target.value })}><option value="">Select a product</option>{options.products?.map(item => <option key={item._id} value={item._id}>{[item.name, item.make, item.model, item.itemCode].filter(Boolean).join(' · ')}</option>)}</select>{!options.products?.length && <small className="muted">No active products available in Product Master.</small>}</label><label className="field-label">Total amount (₹, including tax)<input required type="number" min="0.01" max="100000000" step="0.01" value={sale.totalAmount} onChange={e => setSale({ ...sale, totalAmount: e.target.value })} /></label><div className="payment-create-actions"><button type="button" className="button button-outline" disabled={busy} onClick={closeSaleForm}>Cancel</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving...' : 'Create sale'}</button></div></form></section>}
    <div className="payment-columns"><section className="panel payment-sale-list"><div className="field-section-heading"><h2>{admin ? 'Sales' : 'My sales'}</h2><button className="button button-outline button-sm" disabled={busy} onClick={() => run(async () => {})}>Refresh</button></div><div className="payment-sale-export"><small>Showing {Math.min(6, sales.length)} recent of {salesTotal} sales</small><button type="button" className="button button-outline button-sm" disabled={exportingSales || busy} onClick={exportSales}>{exportingSales ? 'Preparing Excel…' : 'View all / Download Excel'}</button></div>{sales.slice(0, 6).map(s => <button key={s._id} className={'payment-sale-choice' + (selected === s._id ? ' active' : '')} onClick={() => setSelected(s._id)}><b>{s.customerId?.name || 'Customer'} · {s.product}</b><small>{s.salespersonId?.name} · {s.customerPending > 0 ? 'Customer payment due' : s.approvalPending > 0 ? 'Awaiting admin approval' : s.paymentStatus}</small><>{s.approvalPending > 0 && <span className="approval-badge approval-pending">Approval pending: {money(s.approvalPending)}</span>}</><span>{money(s.totalAmount)} · Balance {money(s.balance)}</span>{s.netPaid > s.totalAmount && <small>Overpayment: {money(s.netPaid - s.totalAmount)}</small>}</button>)}{!sales.length && <p>No sales recorded yet.</p>}</section>
    <section className="panel payment-details">{!chosen ? <p>Select a sale to record or review payments.</p> : <><div className="field-section-heading"><h2>{chosen.product}</h2><button type="button" className="button button-outline button-sm" disabled={busy} onClick={closePayment}>Close</button></div><p>{chosen.customerId?.name} · {chosen.paymentStatus?.replace(/^./, letter => letter.toUpperCase())}</p><PendingPaymentFollowup key={chosen._id} sale={chosen} call={call} onRefresh={()=>run(async()=>{})} disabled={busy}/><form className="form-stack" onSubmit={submitPayment}><h3>Record a received payment</h3><div className="payment-method-proof panel"><label className="field-label">Payment method<select value={payment.method} disabled={busy} onChange={e => { setPayment({ ...payment, method: e.target.value, proofUrl: undefined }); setProofPreview(''); }}>{['UPI', 'cash', 'other', ...(options.onlineAvailable ? ['online'] : [])].map(method => <option key={method} value={method}>{method === 'UPI' ? 'UPI' : method === 'cash' ? 'Cash' : method === 'other' ? 'Other' : 'Online checkout'}</option>)}</select></label>{payment.method === 'UPI' && <><div className="payment-proof-actions"><label className="button button-outline">Capture photo<input className="payment-proof-input" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={busy} onChange={e => chooseProof(e.target.files?.[0])} /></label><label className="button button-outline">Upload screenshot<input className="payment-proof-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => chooseProof(e.target.files?.[0])} /></label></div><small className="muted">JPG, PNG, or WebP · maximum 5 MB. Reference / UTR is required below.</small>{busy && <p role="status">Uploading payment proof…</p>}{payment.proofUrl && proofPreview && <img className="payment-proof-preview" src={proofPreview} alt="UPI payment proof preview" />}</>}</div><label className="field-label">Amount (₹)<input required min="0.01" max={chosen.totalAmount / 100} step="0.01" type="number" value={payment.amount} onChange={e => setPayment({ ...payment, amount: e.target.value })} /></label><label className="field-label">Payment reference / UTR {payment.method === 'UPI' ? '(required)' : '(optional)'}<input maxLength="200" required={payment.method === 'UPI'} value={payment.reference} onChange={e => setPayment({ ...payment, reference: e.target.value })} /></label><button className="button button-primary" disabled={busy}>{payment.method === 'online' ? 'Open secure checkout' : 'Submit for confirmation'}</button>{!options.onlineAvailable && <small>Online checkout will be available after Razorpay is configured.</small>}</form><PaymentHistory key={selected} payments={payments} admin={admin} busy={busy} call={call} onRefresh={()=>run(async()=>{})} onCheckout={p=>run(async()=>{const data=await call('/payments/'+p._id+'/checkout');await openCheckout(data.checkout, checkoutPaid);})}/></>}</section></div>
  </section>;
}
