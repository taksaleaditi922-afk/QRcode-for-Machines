import SalesPayments from './SalesPayments.jsx';
import NearbyCustomers from './NearbyCustomers.jsx';
import { loginDestination } from './qr/scan-session.js';
import FieldAppShell from './FieldAppShell.jsx';
import FinanceWorkspace from './FinanceWorkspace.jsx';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { request } from './api.js';
import { brand } from './brand.js';
import CustomerDirectory from './CustomerDirectory.jsx';
import './field.css';
const readUser = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((value || 0) / 100);
export function SalesLogin() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const navigate = useNavigate();
  async function submit(e) { e.preventDefault(); setBusy(true); setError(''); try { const data = await request('/auth/sales/login', { method: 'POST', body: JSON.stringify({ email, password }) }); localStorage.setItem('sales-token', data.token); localStorage.setItem('sales-user', JSON.stringify(data.user)); localStorage.setItem('vr1-active-role', 'sales'); navigate(loginDestination('/sales'), { replace: true }); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  return <main className="field-login"><div className="field-login-brand">{brand.name}<small>VR1 FIELD APP</small></div><section className="panel field-login-card"><span className="eyebrow">SALESPERSON LOGIN</span><h1>Your customers.<br />Your field workspace.</h1><p>Update customers, view admin quotations and track your expense claims.</p><form className="form-stack" onSubmit={submit}><label className="field-label">Work email<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label><label className="field-label">Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>{error && <div className="alert-error" role="alert">{error}</div>}<button className="button button-primary button-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in as salesperson'}</button></form><nav className="field-login-links"><Link to="/login">Admin login</Link><Link to="/engineer">Engineer login</Link></nav></section></main>;
}
function QuoteView({ quote, close }) {
  return <section className="panel field-quote-view"><div className="field-section-heading"><div><span className="eyebrow">READ-ONLY QUOTATION</span><h2>{quote.number}</h2></div><button className="button button-outline" onClick={close}>Back to quotations</button></div><p>{quote.status} · Prepared by {quote.salespersonSnapshot?.name || 'Admin'}</p><p>Created {new Date(quote.createdAt).toLocaleDateString('en-IN')} · Valid until {new Date(quote.validUntil).toLocaleDateString('en-IN')}</p><h3>{quote.customerSnapshot?.name}</h3><p>{quote.customerSnapshot?.mobile}<br />{quote.customerSnapshot?.address}</p><div className="field-quote-lines">{quote.items.map((item, n) => <article key={n}><div><b>{item.name}</b><small>{item.make} · {item.model}</small><p>{item.specifications}</p></div><dl><div><dt>Quantity</dt><dd>{item.quantity}</dd></div><div><dt>Unit price</dt><dd>{money(item.unitPrice * 100)}</dd></div><div><dt>Discount</dt><dd>{item.discount}%</dd></div><div><dt>Tax</dt><dd>{item.tax}%</dd></div><div><dt>Line total</dt><dd>{money(item.total)}</dd></div></dl></article>)}</div><dl className="field-quote-totals">{['subtotal', 'discount', 'tax', 'total'].map(k => <div key={k}><dt>{k}</dt><dd>{money(quote.totals?.[k])}</dd></div>)}</dl><h3>Terms</h3><p className="field-quote-terms">{quote.terms || 'No additional terms.'}</p></section>;
}
export default function FieldPortal({ engineer = false, expenses = false, quotations = false, nearby = false, payments = false }) {
  const prefix = engineer ? 'engineer' : 'sales';
  const token = localStorage.getItem(prefix + '-token');
  const localUser = readUser(prefix + '-user');
  const active = payments ? 'payments' : nearby ? 'nearby' : expenses ? 'expenses' : quotations ? 'quotations' : 'customers';
  const [user, setUser] = useState(null);
  const [quotes, setQuotes] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const navigate = useNavigate();
  const call = (path, options = {}) => request(path, { ...options, headers: { Authorization: `Bearer ${token}` } });
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    call('/field/session', { signal: controller.signal }).then(data => {
      if (data.user.role !== prefix) throw new Error('Use the correct login for this portal.');
      setUser(data.user);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, prefix]);
  async function loadQuotes(signal) {
    setQuoteLoading(true); setError('');
    try { const data = await call('/field/quotations', { signal }); if (!signal?.aborted) setQuotes(data.items); }
    catch (e) { if (!signal?.aborted) setError(e.message); }
    finally { if (!signal?.aborted) setQuoteLoading(false); }
  }
  useEffect(() => {
    setSelected(null); setSearch('');
    if (!user || active !== 'quotations') return;
    const controller = new AbortController(); loadQuotes(controller.signal);
    return () => controller.abort();
  }, [user, active]);
  function logout() {
    localStorage.removeItem(prefix + '-token'); localStorage.removeItem(prefix + '-user');
    navigate(engineer ? '/engineer' : '/sales/login', { replace: true });
  }
  if (!token || !localUser) return <Navigate to={engineer ? '/engineer' : '/sales/login'} replace />;
  return <FieldAppShell role={prefix} user={user || localUser} active={active} onLogout={logout}>
    {error && <div className="alert-error" role="alert">{error}</div>}
    {!user ? <p role="status">{loading ? 'Verifying your account…' : 'Your account could not be verified. Sign out and sign in again.'}</p> : <>
      {active === 'payments' ? <SalesPayments token={token} /> : active === 'nearby' ? <NearbyCustomers token={token} /> : active === 'expenses' ? <FinanceWorkspace token={token} /> : active === 'customers' ? <>
        <div className="staff-welcome"><span className="eyebrow">{engineer ? 'YOUR FIELD WORKSPACE' : `HELLO, ${user.name.split(' ')[0].toUpperCase()}`}</span><h1>Customers</h1><p>{engineer ? 'Find customer contacts and equipment details while on the move.' : 'Find customers and update their details.'}</p></div>
        <CustomerDirectory token={token} role={user.role} />
      </> : selected ? <QuoteView quote={selected} close={() => setSelected(null)} /> : <section>
        <div className="staff-welcome field-section-heading"><div><span className="eyebrow">PREPARED BY YOUR ADMIN</span><h1>Your quotations.</h1><p>Open a quotation to view its products, prices and terms.</p></div><button className="button button-outline" disabled={quoteLoading} onClick={() => loadQuotes()}>Refresh</button></div>
        <label className="field-label">Find a quotation<input value={search} placeholder="Quote number or customer name" onChange={e => setSearch(e.target.value)} /></label>
        {quoteLoading ? <p role="status">Loading quotations…</p> : <div className="field-quote-list">{quotes.filter(q => `${q.number} ${q.customerSnapshot?.name}`.toLowerCase().includes(search.toLowerCase())).map(q => <button className="panel field-quote-card" key={q._id} onClick={() => setSelected(q)}><span><small>{q.number}</small><b>{q.customerSnapshot?.name}</b><small>{q.status} · Valid {new Date(q.validUntil).toLocaleDateString('en-IN')}</small></span><span><b>{money(q.totals?.total)}</b><small>View quotation →</small></span></button>)}{!quotes.length && <div className="panel finance-empty">Your admin’s quotations will appear here.</div>}</div>}
      </section>}
    </>}
  </FieldAppShell>;
}