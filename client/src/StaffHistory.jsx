import { useEffect, useMemo, useState } from 'react';
import { Search, History } from 'lucide-react';
import { request } from './api.js';
import './staff-history.css';

export default function StaffHistory({ token, role }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    request('/field/history', { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(data => { setItems(data.items); setError(''); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token]);
  const types = role === 'engineer' ? ['All', 'Installation', 'Service', 'Visit'] : ['All', 'Quotation', 'Order', 'Customer', 'Visit'];
  const visible = useMemo(() => items.filter(item => (filter === 'All' || item.type === filter) && [item.title, item.customer, item.status, item.details].some(value => String(value || '').toLowerCase().includes(search.trim().toLowerCase()))), [items, filter, search]);
  return <section className="staff-history">
    <div className="staff-welcome"><span className="eyebrow">YOUR WORKSPACE</span><h1>My history</h1><p>{role === 'engineer' ? 'Review your installations, service work and customer visits.' : 'Review your quotations, orders, customers and visits.'}</p></div>
    <div className="panel staff-history-panel">
      <div className="staff-history-toolbar"><label className="staff-history-search"><Search size={18}/><span className="staff-history-sr">Search history</span><input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search your history" /></label><span>{visible.length} {visible.length === 1 ? 'record' : 'records'}</span></div>
      <div className="staff-history-filters" role="group" aria-label="Filter history by type">{types.map(type => <button key={type} type="button" aria-pressed={filter === type} onClick={() => setFilter(type)}>{type}</button>)}</div>
      {error && <p className="alert-error" role="alert">{error}</p>}
      {loading ? <p role="status">Loading history...</p> : !visible.length ? <div className="staff-history-empty"><History size={24}/><b>No records found</b><span>{items.length ? 'Try another search or filter.' : 'Your work history will appear here.'}</span></div> : <div className="staff-history-list">{visible.map(item => <article key={item.type + item.id} className="staff-history-record"><div className="staff-history-record-top"><span className="staff-history-type">{item.type}</span><time>{item.date ? new Date(item.date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : 'Date unavailable'}</time></div><div className="staff-history-record-heading"><h2>{item.title}</h2>{item.status && <span className="staff-history-status">{item.status}</span>}</div>{item.customer && <p>{item.customer}</p>}{item.details && <p className="staff-history-details">{item.details}</p>}</article>)}</div>}
    </div>
  </section>;
}
