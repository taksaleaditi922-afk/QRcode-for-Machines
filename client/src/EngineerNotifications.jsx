import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { request } from './api.js';
import './installation-assignment.css';

export default function EngineerNotifications({ token }) {
  const [data, setData] = useState({ unreadCount: 0, items: [] });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    const load = () => request('/engineer/notifications', { headers: { Authorization: `Bearer ${token}` } })
      .then(result => { if (active) { setData(result); setError(''); } })
      .catch(e => { if (active) setError(e.message); });
    load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [token]);

  async function openNotification(item) {
    try {
      if (!item.readAt) {
        await request(`/engineer/notifications/${item._id}/read`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        });
        setData(current => ({ ...current, unreadCount: Math.max(0, current.unreadCount - 1), items: current.items.map(row => row._id === item._id ? { ...row, readAt: new Date().toISOString() } : row) }));
      }
      setOpen(false);
      navigate(item.type === 'service' ? '/engineer?ticket=' + encodeURIComponent(item.ticketNumber) : '/engineer/assignments');
    } catch (e) {
      setError(e.message);
    }
  }

  return <div className="engineer-notifications">
    <button type="button" className="engineer-notification-trigger" aria-label={`Notifications${data.unreadCount ? `, ${data.unreadCount} unread` : ''}`} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      <Bell size={20} />{data.unreadCount > 0 && <span>{data.unreadCount > 99 ? '99+' : data.unreadCount}</span>}
    </button>
    {open && <section className="engineer-notification-panel" aria-label="Notifications">
      <header><b>Notifications</b><button type="button" aria-label="Close notifications" onClick={() => setOpen(false)}><X size={18} /></button></header>
      {error && <p role="alert">{error}</p>}
      {!data.items.length && <p className="muted">No notifications yet.</p>}
      {data.items.map(item => <button type="button" className={item.readAt ? '' : 'unread'} key={item._id} onClick={() => openNotification(item)}>
        <b>{item.title}</b><span>{item.customerName} · {item.ticketNumber || item.quotationNumber}</span><small>{item.address || 'Address not provided'} · {new Date(item.createdAt).toLocaleString('en-IN')}</small>
      </button>)}
    </section>}
  </div>;
}
