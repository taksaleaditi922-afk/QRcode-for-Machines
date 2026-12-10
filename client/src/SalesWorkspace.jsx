import './sales-handoffs.css';
import AccessControl from './AccessControl.jsx';
import SalesDataHome from './SalesDataHome.jsx';
import { ResourceLinks } from './ProductResources.jsx';
import ProductImport from './ProductImport.jsx';
import { quotationPayload, quotationToday, quotationDefaultTerms, quotationDefaultExpiry } from './quotation-draft.js';
import SalesPayments from './SalesPayments.jsx';
import QRArchive from './QRArchive.jsx';
import OrderHandoffs from './OrderHandoffs.jsx';
import { useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { Plus, MapPin, FileText, RefreshCw, Package, Users, ShoppingCart, Trash2, ScanQrCode, Download, ArrowRight } from 'lucide-react';
import { request as apiRequest } from './api.js';
import { brand } from './brand.js';
import './sales.css';
import './sales-layout.css';
const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n / 100);
const emptyCustomer = { name: '', mobile: '', address: '', ownerName: '', managerName: '', managerMobile: '', source: 'Visit', grade: 'B', creditDays: 0, creditLimit: 0, competitorBrands: '' };
const blankProduct = { name: '', make: '', model: '', specifications: '', price: 0, stock: 0, tax: 18 };
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
function totals(items) {
  return items.reduce((t, i) => { const base = Math.round(i.quantity * i.unitPrice * 100); const discount = Math.round(base * i.discount / 100); const tax = Math.round((base - discount) * i.tax / 100); return { subtotal: t.subtotal + base, discount: t.discount + discount, tax: t.tax + tax, total: t.total + base - discount + tax }; }, { subtotal: 0, discount: 0, tax: 0, total: 0 });
}
async function printQuote(q, request, download=false) {
 const win=download?null:window.open('', '_blank');if(!download&&!win)throw new Error('Allow popups to open the estimate preview.');
 if(win){win.opener=null;win.document.write('<p style="font:14px Arial;padding:24px">Preparing your estimate…</p>');win.document.close();}
 try{const response=await request(q._id?'/sales/quotations/'+q._id+'/pdf':'/sales/quotation-preview',q._id?{}:{method:'POST',body:JSON.stringify(q)});const blob=await response.blob(),url=URL.createObjectURL(blob);
 if(download){const link=document.createElement('a');link.href=url;link.download=response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1]||'estimate.pdf';document.body.append(link);link.click();link.remove();}else win.location.href=url;window.setTimeout(()=>URL.revokeObjectURL(url),600000);
 }catch(error){win?.close();throw error;}
}
export default function SalesWorkspace({ user, fieldMode = false, token, canEditQuotations = true }) {
  const location = useLocation();
  const navigate = useNavigate();
  const accessToken = token || localStorage.getItem('nexus-token');
  const request = (path, options = {}) => apiRequest(path, { ...options, ...(token ? { headers: { ...options.headers, Authorization: `Bearer ${token}` } } : {}) });
  const prefix = `vr1-sales-${user.id}-`;
  const [customers, setCustomers] = useState(() => read(prefix + 'customers', []));
  const [products, setProducts] = useState(() => read(prefix + 'products', []));
  const [quoteError, setQuoteError] = useState(''); const [quoteSuccess, setQuoteSuccess] = useState(''); const quoteFeedback = useRef(null);
  const [quotes, setQuotes] = useState([]); const [orders, setOrders] = useState([]); const [orderCount, setOrderCount] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(true); const [ordersError, setOrdersError] = useState('');
  const [draft, setDraft] = useState(() => read(prefix + 'draft', { clientId: crypto.randomUUID(), customer: '', items: [], validUntil: quotationDefaultExpiry(), terms: quotationDefaultTerms }));
  useEffect(()=>{setDraft(current=>current.terms==='Prices in INR. Installation scheduled after order confirmation. Payment as agreed.'?{...current,terms:quotationDefaultTerms,validUntil:quotationDefaultExpiry()}:current);},[]);
  const [queue, setQueue] = useState(() => read(prefix + 'queue', []));
  const [customerForm, setCustomerForm] = useState(emptyCustomer); const [productForm, setProductForm] = useState(blankProduct);
  const [refreshingCustomers, setRefreshingCustomers] = useState(false);
  const [search, setSearch] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [permissions, setPermissions] = useState([]);
  const [orderConversionAvailable, setOrderConversionAvailable] = useState(true);
  const approval = quote => quote.approvalStatus || (quote.approvedBy ? 'approved' : quote.approvalRequired ? 'pending' : 'not-required');
  const approvalBadge = quote => approval(quote) === 'pending' ? <span className="approval-badge approval-pending">Approval pending</span> : approval(quote) === 'approved' ? <span className="approval-badge approval-approved">Approved</span> : null;
  const admin = user.role === 'admin'; const selected = customers.find(c => c._id === draft.customer && (c.recordType || 'crm') === (draft.customerType || 'crm')); const sum = totals(draft.items);
  const update = values => setDraft(d => ({ ...d, ...values, ...(values.items ? { items: values.items.map(item => { const p = products.find(p => p._id === item.product); const wholesale = p?.wholesalePrice > 0 && p?.minWholesaleQty > 0 && item.quantity >= p.minWholesaleQty; return { ...item, unitPrice: wholesale ? p.wholesalePrice / (p.wholesalePriceIncludesTax ? 1 + p.tax / 100 : 1) : p?.price ?? item.unitPrice }; }) } : {}) }));
  useEffect(() => { localStorage.setItem(prefix + 'draft', JSON.stringify(draft)); }, [draft, prefix]);
  useEffect(() => { localStorage.setItem(prefix + 'queue', JSON.stringify(queue)); }, [queue, prefix]);
  async function load() {
    let handoffsChecked = false;
    if (admin) { setOrdersLoading(true); setOrdersError(''); }
    try {
    const access = await request('/sales/access'); setPermissions(access.permissions || []); setOrderConversionAvailable(access.orderConversionAvailable !== false);
    const results = await Promise.allSettled(['/field/customers', '/sales/products', '/sales/quotations', ...(admin ? ['/sales/orders'] : [])].map(p => request(p)));
    const setters = [setCustomers, setProducts, setQuotes, setOrders];
    results.forEach((r, i) => { if (r.status === 'fulfilled') { setters[i](r.value.items); if (i === 3) setOrderCount(r.value.total ?? r.value.items.length); if (i === 0) localStorage.setItem(prefix + 'customers', JSON.stringify(r.value.items));
      if (i === 1) localStorage.setItem(prefix + 'products', JSON.stringify(r.value.items.map(({ preInstallationChecklist, packingList, documents, diagram, video, videoUrl, warrantyMonths, manufacturingDate, ...base }) => base))); } });
    handoffsChecked = true;
    if (admin && results[3]?.status === 'rejected') setOrdersError(results[3].reason.message || 'Unable to load installation handoffs.');
    const failure = results.find(r => r.status === 'rejected'); if (failure) throw failure.reason;
    } catch (error) { if (admin && !handoffsChecked) setOrdersError(error.message || 'Unable to load installation handoffs.'); throw error; } finally { if (admin) setOrdersLoading(false); }
  }
  useEffect(() => { load().catch(e => setMessage(e.message)); const on = () => setOnline(true); const off = () => setOnline(false); window.addEventListener('online', on); window.addEventListener('offline', off); return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); }; }, []);
  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    const timer = setTimeout(() => request('/sales/products?search=' + encodeURIComponent(search), { signal: controller.signal }).then(data => setProducts(data.items)).catch(e => { if (!controller.signal.aborted) setMessage(e.message); }), 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, online]);
  async function refreshCustomers() {
    setRefreshingCustomers(true); setMessage('');
    try { const data = await request('/field/customers'); setCustomers(data.items); localStorage.setItem(prefix + 'customers', JSON.stringify(data.items)); }
    catch (error) { setMessage(error.message); }
    finally { setRefreshingCustomers(false); }
  }
  async function deleteQuotation(q) {
    if (!window.confirm('Delete quotation ' + q.number + '? It will be removed from the quotation register.')) return;
    await run(async () => {
      await request('/sales/quotations/' + q._id, { method: 'DELETE', body: JSON.stringify({ version: q.version }) });
      setQuotes(items => items.filter(item => item._id !== q._id)); setMessage('Quotation deleted.');
    });
  }
  async function run(fn) { setBusy(true); setMessage(''); try { await fn(); } catch (e) { setMessage(e.message); } finally { setBusy(false); } }
  async function sync() {
    if (!canEditQuotations) return;
    for (const q of [...queue]) {
      const record = await request('/sales/quotations', { method: 'POST', body: JSON.stringify(q) });
      setQueue(current => current.filter(i => i.clientId !== q.clientId));
      setMessage(`Synced ${record.number}. Review current prices before sending.`);
    } await load();
  }
  function add(p) { const found = draft.items.find(i => i.product === p._id); if (p.itemType !== 'service' && (found?.quantity || 0) >= p.stock) { setMessage('No more stock available.'); return; } update({ items: found ? draft.items.map(i => i.product === p._id ? { ...i, quantity: i.quantity + 1 } : i) : [...draft.items, { product: p._id, name: p.name, make: p.make, model: p.model, specifications: p.specifications, unitPrice: p.price, tax: p.tax, discount: p.discountType === 'amount' ? (p.price ? Math.min(100, (p.discount || 0) / p.price * 100) : 0) : (p.discount || 0), quantity: 1 }] }); }
  useEffect(() => { if (quoteError) { quoteFeedback.current?.focus({ preventScroll: true }); quoteFeedback.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, [quoteError]);
  async function submitQuote() {
    setBusy(true); setQuoteError(''); setQuoteSuccess('');
    try { await saveQuote(); } catch (error) { setQuoteError(error.message || 'The quotation could not be saved. Please try again.'); } finally { setBusy(false); }
  }
  async function saveQuote() {
    const payload = quotationPayload(draft, selected);
    if (!online) { if (!queue.some(q => q.clientId === payload.clientId)) setQueue(q => [...q, payload]); setQuoteSuccess('Quotation queued on this device. Reconnect and use Sync to save it to the server.'); }
    else { const record = await request('/sales/quotations', { method: 'POST', body: JSON.stringify(payload) }); if (!record?._id || !record?.number) throw new Error('The server did not confirm the save. Please retry; your draft has been retained.'); setQuotes(current => [record, ...current.filter(q => q._id !== record._id)]); setQuoteSuccess(`${record.number} saved successfully. You can find it in the quotation register below.`); }
    setDraft({ ...draft, clientId: crypto.randomUUID(), items: [], extendedWarranty: false });
  }
  async function saveCustomer(e) { e.preventDefault(); await run(async () => { const edit = customerForm._id; await request('/sales/customers' + (edit ? '/' + edit : ''), { method: edit ? 'PATCH' : 'POST', body: JSON.stringify(customerForm) }); setCustomerForm(emptyCustomer); await load(); setMessage('Customer saved to CRM.'); }); }
  function gps() { if (!navigator.geolocation) { setMessage('GPS unavailable. Enter the address and coordinates manually.'); return; } navigator.geolocation.getCurrentPosition(p => setCustomerForm(c => ({ ...c, location: { latitude: p.coords.latitude, longitude: p.coords.longitude } })), () => setMessage('Location access unavailable. Enter the address and coordinates manually.'), { enableHighAccuracy: true, timeout: 15000 }); }
  const field = (key, label, type = 'text') => <label className="field-label" key={key}>{label}<input type={type} value={customerForm[key] ?? ''} required={['name', 'mobile', 'address'].includes(key)} onChange={e => setCustomerForm({ ...customerForm, [key]: type === 'number' ? Number(e.target.value) : e.target.value })} /></label>;
  const preview = (q,download=false) => run(async()=>{if(!admin&&!permissions.includes('export'))throw new Error('Export permission required.');await printQuote(q,request,download);});
  async function status(q, status) { await request(`/sales/quotations/${q._id}/status`, { method: 'PATCH', body: JSON.stringify({ status, version: q.version }) }); await load(); }
  const quotationView = <><div className="sales-stats">{[['Quotations', quotes.length], ['Accepted', quotes.filter(q => q.status === 'Accepted').length], fieldMode ? ['Catalogue products', products.length] : ['Orders', orderCount], ['Pipeline value', money(quotes.filter(q => ['Draft', 'Sent', 'Accepted'].includes(q.status)).reduce((t, q) => t + q.totals.total, 0))]].map(([name, value]) => <article className="panel" key={name}><small>{name}</small><strong>{value}</strong></article>)}</div>
      {canEditQuotations && <div className="sales-compose"><section className="panel sales-panel sales-compose-panel"><div className="sales-panel-intro"><span className="eyebrow">01 / CUSTOMER & PRODUCTS</span><h2>Create a quotation</h2><p>Select an existing customer and add products from your catalogue.</p></div><div className="field-label sales-customer-field"><div className="sales-field-heading"><label htmlFor="quotation-customer">Customer</label><button type="button" className="sales-refresh-customers" aria-label="Refresh customers" title="Reload existing customers" disabled={busy || !online || refreshingCustomers} onClick={refreshCustomers}><RefreshCw size={13} className={refreshingCustomers ? 'spin' : ''} /><span>{refreshingCustomers ? 'Refreshing' : 'Refresh'}</span></button></div><select id="quotation-customer" value={draft.customer ? `${draft.customerType || 'crm'}:${draft.customer}` : ''} onChange={e => { const [customerType, customer] = e.target.value.split(':'); update({ customer: customer || '', customerType: customerType || 'crm', placeOfSupply:'' }); }}><option value="">Choose a customer</option>{customers.map(c => <option key={`${c.recordType || 'crm'}:${c._id}`} value={`${c.recordType || 'crm'}:${c._id}`}>{c.name} · {c.mobile}</option>)}</select></div>{!customers.length && <p className="muted">No existing customers found. Add a customer from Customers, then refresh this list.</p>}{selected && <div className="sales-customer-summary"><b>{selected.name} <span className="role-pill">{selected.recordType === 'registered' ? 'Registered customer' : `Grade ${selected.grade}`}</span></b><p>{selected.address}</p><small>{selected.mobile} · {selected.creditDays || 0} day credit · Limit {money((selected.creditLimit || 0) * 100)}</small>{false && <p className="sales-warning">Admin approval required before order conversion.</p>}</div>}
      <label className="field-label sales-product-search">Find products<input placeholder="Name, make or model…" value={search} onChange={e => setSearch(e.target.value)} /></label><div className="sales-products">{products.filter(p => `${p.name} ${p.make} ${p.model}`.toLowerCase().includes(search.toLowerCase())).map(p => <article key={p._id}><span><b>{p.name}</b>{fieldMode && <ResourceLinks id={p._id} token={accessToken} resources={p} />}<small>{p.make} · {p.model}</small><small>{p.itemType === 'service' ? 'Service' : p.stock ? `${p.stock} in stock` : 'Out of stock'} · {p.tax}% tax</small></span><span><b>{money(p.price * 100)}</b><button disabled={p.itemType !== 'service' && !p.stock} className="button button-outline button-sm" onClick={() => add(p)}><Plus size={14} /> Add</button></span></article>)}{!products.length && <div className="sales-catalogue-empty"><Package size={25} /><b>Your product catalogue is empty</b><p>Add products in Product master to start building quotations.</p>{admin && <NavLink to="/admin/masters/products">Open Product master <Plus size={13} /></NavLink>}</div>}</div></section>
      <section className="panel sales-panel sales-review-panel"><div className="sales-panel-intro"><span className="eyebrow">02 / REVIEW & GENERATE</span><h2>Quotation summary <span className="sales-item-count">{draft.items.length} items</span></h2><p>Review pricing and terms before saving or sharing.</p></div>{!draft.items.length && <div className="sales-empty"><ShoppingCart size={30} /><p>Add products to start your quotation.</p></div>}{draft.items.map((i, index) => <div className="sales-cart-row" key={i.product}><b>{i.name}</b><small>{i.make} · {i.model} · {money(i.unitPrice * 100)}</small><div><label>Qty<input aria-label={`Quantity for ${i.name}`} type="number" min="1" max="100" value={i.quantity} onChange={e => update({ items: draft.items.map((v, n) => n === index ? { ...v, quantity: Number(e.target.value) } : v) })} /></label><label>Discount %<input aria-label={`Discount for ${i.name}`} type="number" min="0" max="100" value={i.discount} onChange={e => update({ items: draft.items.map((v, n) => n === index ? { ...v, discount: Number(e.target.value) } : v) })} /></label><button className="button button-sm" onClick={() => update({ items: draft.items.filter((_, n) => n !== index) })}>Remove</button></div></div>)}<label className="sales-warranty-option"><input type="checkbox" checked={draft.extendedWarranty === true} onChange={e => update({ extendedWarranty: e.target.checked })}/><span><b>Extended warranty applies</b><small>Applies to all machines in this quotation. Record the agreed coverage terms separately.</small></span></label><div className="sales-totals">{Object.entries(sum).map(([k, v]) => <div key={k}><span>{k}</span><b>{money(v)}</b></div>)}</div><label className="field-label">Valid until<input type="date" min={quotationToday()} value={draft.validUntil} onChange={e => update({ validUntil: e.target.value })} /></label><label className="field-label">Place of supply<input value={draft.placeOfSupply || selected?.state || ""} placeholder="e.g. 36-Telangana" onChange={e=>update({placeOfSupply:e.target.value})}/></label><label className="field-label">Terms and conditions<textarea rows="3" value={draft.terms} onChange={e => update({ terms: e.target.value })} /></label><div className="sales-quote-feedback" ref={quoteFeedback} tabIndex={-1}>{quoteError && <div className="alert-error" role="alert">{quoteError}</div>}{quoteSuccess && <div className="info-note" role="status">{quoteSuccess}</div>}</div><div className="sales-actions"><button className="button button-outline" disabled={busy || !selected || !draft.items.length} onClick={() => preview({ ...draft, number: 'DRAFT-' + draft.clientId.slice(0, 8), customerSnapshot: selected, salesperson: user.id })}>Preview PDF</button><button disabled={busy} className="button button-primary" onClick={submitQuote}>{busy ? 'Saving?' : online ? 'Save quotation' : 'Queue quotation'}</button></div><small className="muted">Draft saved on this device. Estimates use your company’s standard quotation format.</small></section></div>}
      <section className="panel sales-panel sales-register"><div className="sales-register-heading"><div><span className="eyebrow">QUOTATION HISTORY</span><h2>Quotation register</h2></div><span className="sales-item-count">{quotes.length} quotations</span></div>{admin && !orderConversionAvailable && <p className="info-note">Installation order creation is unavailable on this database. Check the MySQL connection and retry.</p>}{fieldMode ? <div className="sales-field-quotes">{quotes.map(q => <article className="sales-field-quote" key={q._id}><div><b>{q.number}</b><span className="role-pill">{q.status}</span></div>{approvalBadge(q)}{q.extendedWarranty === true && <span className="role-pill">Extended warranty</span>}<h3>{q.customerSnapshot?.name}</h3><p>Prepared by {q.salespersonSnapshot?.name || 'Admin'} ? Valid {new Date(q.validUntil).toLocaleDateString('en-IN')}</p><div><strong>{money(q.totals?.total || 0)}</strong><button className="button button-outline button-sm" onClick={() => preview(q)}>Preview PDF</button><button className="button button-primary button-sm" disabled={busy} onClick={()=>preview(q,true)}>Download PDF</button></div></article>)}{!quotes.length && <p className="muted">Your quotations and admin quotations will appear here.</p>}</div> : <div className="table-scroll"><table><thead><tr><th>Quotation</th><th>Customer</th><th>Total</th><th>Status</th><th>Next action</th>{admin && <th className="sales-quote-delete-cell"><span className="sales-visually-hidden">Delete</span></th>}</tr></thead><tbody>{quotes.map(q => <tr key={q._id}><td><button type="button" className="sales-quote-number" title="Preview quotation / PDF" onClick={() => preview(q)}>{q.number}</button><br /><small>Valid {new Date(q.validUntil).toLocaleDateString('en-IN')}</small></td><td>{q.customerSnapshot.name}</td><td>{money(q.totals.total)}</td><td><span className="role-pill">{q.status}</span>{approvalBadge(q)}{q.extendedWarranty === true && <><br/><small>Extended warranty applies</small></>}</td><td><div className="sales-actions quotation-row-actions">{admin && q.status === 'Converted to Order' && <NavLink className="button button-primary button-sm" to={'/admin/sales/orders?quotation='+q._id}>Manage installation <ArrowRight size={14} /></NavLink>}<button type="button" className="button button-outline button-sm" disabled={busy} onClick={()=>preview(q,true)}><Download size={14} /> Download PDF</button>{admin && !['Rejected', 'Expired', 'Converted to Order'].includes(q.status) ? <><button disabled={busy || (!(q.approvalRequired&&!q.approvedBy)&&!orderConversionAvailable)} className="button button-primary button-sm" onClick={() => run(async () => { const discountOnly=q.approvalRequired&&!q.approvedBy;await request('/sales/quotations/'+q._id+(discountOnly?'/discount-approval':'/approve'),{method:'POST',...(discountOnly?{body:JSON.stringify({version:q.version})}:{})});await load();setMessage(discountOnly?'Discount approved. The quotation PDF is ready to share.':'Order created. Assign an engineer to each machine below.');if(!discountOnly)navigate('/admin/sales/orders?quotation='+q._id);})}>{q.approvalRequired&&!q.approvedBy?'Approve discount':'Create order & assign'}</button><button disabled={busy} className="button button-outline button-sm" onClick={() => run(() => status(q, 'Rejected'))}>Reject</button></> : null}</div></td>{admin && <td className="sales-quote-delete-cell">{q.status !== 'Converted to Order' && <button type="button" disabled={busy} className="sales-delete-icon" title="Delete quotation" aria-label={`Delete quotation ${q.number}`} onClick={() => deleteQuotation(q)}><Trash2 size={15} /></button>}</td>}</tr>)}</tbody></table>{!quotes.length && <p className="muted">Saved quotations will appear here.</p>}</div>}</section></>;
  return <div className="sales-workspace">{fieldMode ? <div className="staff-welcome"><span className="eyebrow">CREATE & SHARE</span><h1>Quotations</h1><p>Create a quotation using existing customers and catalogue prices. Product changes are managed by admin.</p></div> : <><div className="page-heading"><div><span className="eyebrow">VR1 · FIELD SALES</span><h1>Sales</h1><p>Manage quotations, payments and installations.</p></div><span className={'sales-connection ' + (!online ? 'offline' : '')}>{online ? '● Connected' : '● Offline'} · {queue.length} queued</span></div>
    <nav className="sales-tabs">{[['', 'Overview', Users], ['quotations','Quotations',FileText], ['orders', 'Installation assignments', ShoppingCart], ['payments', 'Payments', FileText], ...(admin ? [['settings', 'Access & audit', Users]] : [])].map(([path, name, Icon]) => <NavLink key={path} to={'/admin/sales' + (path ? '/' + path : '')} end><Icon size={16} />{name}</NavLink>)}<button className="button button-outline button-sm" disabled={busy || !online} onClick={() => run(sync)}><RefreshCw size={14} /> Sync {queue.length || ''}</button></nav></>}
    {message && <div className="sales-message" role="status">{message}</div>}
    {canEditQuotations && location.pathname.endsWith('/quotations') && queue.length > 0 && <section className="panel sales-panel"><h2>Pending sync</h2><p className="muted">If sync reports a conflict, reopen the draft to review customer, products and availability.</p>{queue.map(q => <div className="sales-actions" key={q.clientId}><span>{customers.find(c => c._id === q.customer)?.name || 'Customer'} · {q.items.length} items</span><button className="button button-outline button-sm" onClick={() => { setDraft({ ...q, validUntil: q.validUntil.slice(0, 10) }); setQueue(current => current.filter(i => i.clientId !== q.clientId)); setMessage('Queued quotation reopened in the editor. Review and save it again.'); }}>Reopen draft</button></div>)}</section>}
    <Routes><Route index element={fieldMode?quotationView:<SalesDataHome token={accessToken} admin={admin} />} />
      <Route path="quotations" element={quotationView} />
      <Route path="payments" element={<SalesPayments token={localStorage.getItem('nexus-token')} admin />} />
      <Route path="customers" element={<Navigate to="/admin/customers" replace />} />
      <Route path="products" element={<Navigate to="/admin/masters/products" replace />} />
      <Route path="orders" element={<section className="sales-order-workspace">{ordersLoading && <p role="status">Loading installation handoffs…</p>}{ordersError && <div className="sales-message" role="alert"><p>Installation handoffs could not be loaded. Your orders have not been removed.</p><button type="button" className="button button-outline" disabled={ordersLoading} onClick={() => { setMessage(''); load().catch(e => setMessage(e.message)); }}><RefreshCw size={16} /> Try again</button></div>}{!ordersError && <OrderHandoffs orders={orders} token={accessToken} onAssigned={load} />}</section>} />
      <Route path="qr-archive" element={<section className="panel sales-panel"><QRArchive token={accessToken} canDelete={admin} /></section>} />
      {admin && <Route path="settings" element={<AccessControl />} /> }
    </Routes></div>;
}
