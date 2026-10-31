import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, FileText, RefreshCw } from 'lucide-react';
import { request } from './api.js';
import './claim-notifications.css';
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((value || 0) / 100);
export const claimReviewUrl = item => `/admin/expenses?staff=${encodeURIComponent(item.staff)}&claim=${item.claimId}`;
export function usePendingClaims(token, page = 1, limit = 20) {
  const [data, setData] = useState(null); const [error, setError] = useState(''); const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!token) return;
    let controller; let disposed = false;
    const refresh = async () => {
      controller?.abort(); const current = new AbortController(); controller = current;
      try { const result = await request(`/finance/pending-claims?page=${page}&limit=${limit}`, { headers: { Authorization: `Bearer ${token}` }, signal: current.signal }); if (!disposed) { setData(result); setError(''); } }
      catch (e) { if (!disposed && !current.signal.aborted) setError(e.message); }
    };
    refresh(); const timer = setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    window.addEventListener('focus', refresh); window.addEventListener('finance:changed', refresh);
    return () => { disposed = true; controller?.abort(); clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('finance:changed', refresh); };
  }, [token, page, limit, revision]);
  return { data, error, refresh: () => setRevision(n => n + 1) };
}
export default function AdminClaimNotifications({ token }) {
  const { data, error, refresh } = usePendingClaims(token, 1, 8); const [open, setOpen] = useState(false); const root = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = e => { if (!root.current?.contains(e.target)) setOpen(false); }; const escape = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div className="claim-notifications" ref={root}><button className="icon-button claim-notification-bell" aria-label={data?.total ? `${data.total} expense claims awaiting approval` : error ? 'Expense notifications unavailable' : 'Expense claim notifications'} aria-expanded={open} aria-controls="claim-notification-menu" onClick={() => { setOpen(!open); if (!open) refresh(); }}><Bell size={18} />{data?.total > 0 && <span className="claim-badge">{data.total > 99 ? '99+' : data.total}</span>}{error && <span className="claim-badge">!</span>}</button>{open && <section className="claim-notification-menu" id="claim-notification-menu" aria-label="Expense claim notifications"><header><div><b>Expense approvals</b><small>{data ? `${data.total} pending · ${money(data.amount)}` : 'Checking for new claims…'}</small></div><button className="icon-button" aria-label="Refresh expense notifications" onClick={refresh}><RefreshCw size={15} /></button></header>{error && <p className="alert-error" role="alert">{error}</p>}{data?.items.map(item => <Link key={item.claimId} to={claimReviewUrl(item)} onClick={() => setOpen(false)} className="claim-notification-item"><FileText size={17} /><span><b>{item.name} <small>· {item.role}</small></b><span>{item.category} · {money(item.amount)}</span><small>{item.customerName} · {new Date(item.submittedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</small><em>Review claim →</em></span></Link>)}{data && !data.total && <p className="claim-inbox-empty">No expense claims awaiting approval.</p>}<Link className="claim-notification-footer" to="/admin/expenses" onClick={() => setOpen(false)}>Open all expense claims</Link></section>}</div>;
}
export function PendingClaimInbox({ token }) {
  const [page, setPage] = useState(1); const { data, error, refresh } = usePendingClaims(token, page, 10);
  useEffect(() => { if (data && page > Math.max(1, Math.ceil(data.total / data.limit))) setPage(Math.max(1, Math.ceil(data.total / data.limit))); }, [data, page]);
  return <section className="panel claim-inbox"><div className="finance-heading"><div><span className="eyebrow">ACTION REQUIRED</span><h2>Expense claims awaiting approval {data?.total > 0 && <span className="finance-count">{data.total}</span>}</h2><p>Claims from engineers and salespeople. Open a claim to check its bills, then approve or deny it.</p></div><button className="button button-outline button-sm" onClick={refresh}><RefreshCw size={14} /> Refresh</button></div>{error && <p className="alert-error" role="alert">{error}</p>}{!data && !error && <p role="status">Loading pending claims…</p>}{data?.items.map(item => <Link className="claim-inbox-row" key={item.claimId} to={claimReviewUrl(item)}><span><b>{item.name} <small>· {item.role}</small></b><small>{item.category} · {item.customerName} · {item.receiptCount} bill(s)</small><small>{item.purpose}</small></span><span><b>{money(item.amount)}</b><small>Review & approve / deny →</small></span></Link>)}{data && !data.total && <p className="claim-inbox-empty">All caught up. New claims appear here and in the notification bell.</p>}{data && data.total > data.limit && <div className="finance-actions"><button className="button button-outline button-sm" disabled={page === 1} onClick={() => setPage(n => n - 1)}>Previous</button><span>Page {page}</span><button className="button button-outline button-sm" disabled={page * data.limit >= data.total} onClick={() => setPage(n => n + 1)}>Next</button></div>}</section>;
}
