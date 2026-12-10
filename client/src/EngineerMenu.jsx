import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Camera, ClipboardList, Menu, Receipt, Wrench, X, ClipboardCheck, History } from 'lucide-react';
import { request } from './api.js';
import './engineer-menu.css';

export default function EngineerMenu({ attendanceTarget = '/engineer/attendance', showAttendance }) {
  const [open, setOpen] = useState(false);
  const [attendanceVisible, setAttendanceVisible] = useState(true);
  useEffect(() => {
    if (!open || showAttendance !== undefined) return;
    const token = localStorage.getItem('engineer-token');
    if (!token) return;
    const controller = new AbortController();
    request('/access-control/me', { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal }).then(access => setAttendanceVisible(access['attendance.page'] !== 'hidden')).catch(() => {});
    return () => controller.abort();
  }, [open, showAttendance]);
  const trigger = useRef(null); const close = useRef(null); const location = useLocation();
  useEffect(() => { setOpen(false); }, [location.pathname, location.hash]);
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; close.current?.focus();
    const escape = e => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('keydown', escape);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', escape); };
  }, [open]);
  function dismiss() { setOpen(false); trigger.current?.focus(); }
  return <div className="engineer-menu">
    <button ref={trigger} type="button" className="engineer-menu-trigger" aria-label="Open engineer menu" aria-expanded={open} aria-controls="engineer-sidebar" onClick={() => setOpen(true)}><Menu size={23} /></button>
    {open && <div className="engineer-menu-layer" onKeyDown={e => {
      if (e.key !== 'Tab') return;
      const buttons = e.currentTarget.querySelectorAll('aside button, aside a'); const first = buttons[0]; const last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }}>
      <button className="engineer-menu-backdrop" aria-label="Close engineer menu" tabIndex={-1} onClick={dismiss} />
      <aside id="engineer-sidebar" className="engineer-sidebar" role="dialog" aria-modal="true" aria-label="Engineer menu">
        <header><div><small>ENGINEER APP</small><strong>Your workspace</strong></div><button ref={close} type="button" aria-label="Close engineer menu" onClick={dismiss}><X size={22} /></button></header>
        <nav aria-label="Engineer app navigation">{[{ to: '/engineer/assignments', label: 'Assigned installations', Icon: ClipboardCheck }, { to: /^\/m\/[^/]+\/engineer$/.test(location.pathname) ? location.pathname : '/engineer/installation', label: 'Installation', Icon: Wrench }, { to: '/engineer/expenses', label: 'Expense claims', Icon: Receipt }, { to: attendanceTarget, label: 'Attendance', Icon: Camera }, { to: '/engineer', label: 'My jobs', Icon: ClipboardList }, { to: '/engineer/customers', label: 'Customers', Icon: ClipboardList }, { to: '/engineer/documents', label: 'Documents', Icon: ClipboardList }, { to: '/engineer/history', label: 'My history', Icon: History }].filter(({ label }) => label !== 'Attendance' || (showAttendance ?? attendanceVisible)).map(({ to, label, Icon }) => <Link key={label} to={to} onClick={() => { dismiss(); if (to.includes('#')) requestAnimationFrame(() => document.getElementById(to.split('#')[1])?.scrollIntoView({ block: 'center', behavior: 'smooth' })); }} aria-current={location.pathname === to ? 'page' : undefined}><Icon size={21} /><span>{label}</span></Link>)}</nav>
      </aside>
    </div>}
  </div>;
}
