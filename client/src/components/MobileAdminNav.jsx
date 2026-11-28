import { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Gauge, Users, LifeBuoy, BriefcaseBusiness, Menu } from 'lucide-react';

export default function MobileAdminNav({ role, drawerOpen, onOpen, onClose }) {
  const { pathname } = useLocation();
  useEffect(() => { onClose(); }, [pathname]);
  useEffect(() => {
    if (!drawerOpen || !window.matchMedia('(max-width: 1024px)').matches) return;
    const drawer = document.getElementById('workspace-navigation');
    if (!drawer) return;
    const previous = document.activeElement, overflow = document.body.style.overflow;
    const focusable = () => [...drawer.querySelectorAll('button, a[href], input, select')].filter(node => !node.disabled && node.getClientRects().length);
    document.body.style.overflow = 'hidden';
    focusable()[0]?.focus();
    const keydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab') return;
      const targets = focusable(), first = targets[0], last = targets[targets.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const resize = () => { if (!window.matchMedia('(max-width: 1024px)').matches) onClose(); };
    document.addEventListener('keydown', keydown);window.addEventListener('resize', resize);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', keydown);window.removeEventListener('resize', resize);if(previous?.isConnected)previous.focus(); };
  }, [drawerOpen]);
  const links = [
    { to: '/admin', label: 'Home', Icon: Gauge, end: true },
    { to: '/admin/customers', label: 'Customers', Icon: Users },
    { to: '/admin/service', label: 'Service', Icon: LifeBuoy },
    ...(role === 'admin' ? [{ to: '/hr', label: 'HR', Icon: BriefcaseBusiness }] : [])
  ];
  return <nav className="mobile-admin-nav" aria-label="Mobile workspace navigation">
    {links.map(({ to, label, Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => 'mobile-admin-link' + (isActive ? ' active' : '')}><Icon size={21} strokeWidth={1.8}/><span>{label}</span></NavLink>)}
    <button type="button" className={'mobile-admin-link' + (drawerOpen ? ' active' : '')} aria-expanded={drawerOpen} aria-controls="workspace-navigation" onClick={drawerOpen ? onClose : onOpen}><Menu size={21}/><span>More</span></button>
  </nav>;
}
