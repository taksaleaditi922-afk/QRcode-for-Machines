import BrandLogo from './BrandLogo.jsx';
import EngineerMenu from './EngineerMenu.jsx';
import EngineerNotifications from './EngineerNotifications.jsx';
import QRQueue from './qr/QRQueue.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CalendarDays, ClipboardList, FileText, LogOut, Receipt, MapPin, Wallet, Users, WifiOff, Wrench, History } from 'lucide-react';
import './staff-app.css';
export default function FieldAppShell({ role = 'sales', user, active, onLogout, access, hideNavigation = false, children }) {
  const engineer = role === 'engineer'; const location = useLocation(); const scrollArea = useRef(null); const shell = useRef(null);
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const navigation = engineer
    ? [{ key: 'jobs', label: 'Jobs', to: '/engineer', Icon: ClipboardList }, { key: 'assignments', label: 'Installations', to: '/engineer/assignments', Icon: Wrench }, { key: 'attendance', label: 'Attendance', to: '/engineer/attendance', Icon: CalendarDays }, { key: 'expenses', label: 'Expenses', to: '/engineer/expenses', Icon: Receipt }]
    : [{ key: 'customers', label: 'Customers', to: '/sales', Icon: Users }, { key: 'documents', label: 'Documents', to: '/sales/documents', Icon: FileText }, { key: 'history', label: 'History', to: '/sales/history', Icon: History }, { key: 'nearby', label: 'Nearby', to: '/sales/nearby', Icon: MapPin }, { key:'quotations',label:'Quotations',to:'/sales/quotations',Icon:FileText }, { key: 'payments', label: 'Payments', to: '/sales/payments', Icon: Wallet }, { key: 'expenses', label: 'Expense claims', to: '/sales/expenses', Icon: Receipt }, { key: 'attendance', label: 'Attendance', to: '/sales/attendance', Icon: ClipboardList }];
  const items = navigation.filter(({ key }) => (key !== 'attendance' || access?.['attendance.page'] !== 'hidden') && (key !== 'quotations' || access?.['sales.quotations'] !== 'hidden'));
  useEffect(() => { if (user) localStorage.setItem('vr1-active-role', role); }, [role, user?.id]);
  useEffect(() => {
    document.body.classList.add('staff-app-active');
    let frame;
    const resize = () => {
      const viewport = window.visualViewport;
      shell.current?.style.setProperty('--staff-viewport-height', `${viewport?.height || window.innerHeight}px`);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const focused = document.activeElement;
        if (scrollArea.current?.contains(focused) && focused?.matches('input, select, textarea')) focused.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      });
    };
    resize();
    window.visualViewport?.addEventListener('resize', resize);
    window.addEventListener('resize', resize);
    return () => { cancelAnimationFrame(frame); window.visualViewport?.removeEventListener('resize', resize); window.removeEventListener('resize', resize); document.body.classList.remove('staff-app-active'); };
  }, []);
  useEffect(() => { const on = () => setOnline(true); const off = () => setOnline(false); window.addEventListener('online', on); window.addEventListener('offline', off); return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); }; }, []);
  useEffect(() => { scrollArea.current?.scrollTo({ top: 0, behavior: 'instant' }); }, [location.pathname]);
  return <div ref={shell} className={'field-app staff-shell' + (hideNavigation ? ' staff-shell-login' : '') + (engineer ? ' staff-shell-engineer' : '')}>
    <header className="staff-header"><div className="staff-header-inner"><Link className="staff-brand" to={engineer ? '/engineer' : '/sales'}><BrandLogo /></Link><div className="staff-account">{engineer && !hideNavigation && user?.id && <EngineerNotifications token={localStorage.getItem('engineer-token')} />}{engineer && !hideNavigation && <EngineerMenu showAttendance={access ? access['attendance.page'] !== 'hidden' : undefined} />}{user && <div className="staff-profile"><span className="staff-avatar" aria-hidden="true">{user.name?.[0]?.toUpperCase() || 'U'}</span><span className="staff-profile-name"><b>{user.name}</b><small>{engineer ? 'Engineer' : 'Sales'}</small></span></div>}{onLogout && <button type="button" className="staff-signout" aria-label="Sign out" title="Sign out" onClick={onLogout}><LogOut size={19} /></button>}</div></div></header>
    <main ref={scrollArea} className="field-app-main staff-main">{!online && <div className="staff-offline" role="status"><WifiOff size={16} /> You’re offline. Reconnect to load or submit updates.</div>}{engineer && user?.id && <QRQueue engineerId={user.id} token={localStorage.getItem('engineer-token')} />}{children}</main>
    {!hideNavigation && !engineer && <nav className="staff-bottom-nav" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} aria-label="Sales app navigation">{items.map(({ key, label, to, Icon }) => <Link key={key} to={to} className={'staff-nav-item' + (active === key ? ' active' : '')} aria-current={active === key ? 'page' : undefined}><span><Icon size={21} strokeWidth={active === key ? 2.3 : 1.8} /></span><b>{label}</b></Link>)}</nav>}
  </div>;
}
