import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { BriefcaseBusiness, ChevronDown, ChevronRight } from 'lucide-react';
import { hrPages } from './hr-pages.js';
import './hr.css';

export default function HrSidebar({ role, onNavigate }) {
  const { pathname } = useLocation();
  const inHr = pathname === '/hr' || pathname.startsWith('/hr/');
  const [expanded, setExpanded] = useState(inHr);
  useEffect(() => { if (inHr) setExpanded(true); }, [pathname, inHr]);
  if (role !== 'admin') return null;
  return <div className="nav-group hr-sidebar">
    <button type="button" className={'nav-link hr-sidebar-toggle' + (inHr ? ' active' : '')} aria-expanded={expanded} aria-controls="hr-payroll-navigation" onClick={() => setExpanded(value => !value)}>
      <BriefcaseBusiness size={17} strokeWidth={1.8} /><span>HR &amp; Payroll</span>{expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
    </button>
    <div id="hr-payroll-navigation" className="hr-sidebar-children" hidden={!expanded}>
      {hrPages.map(({ slug, title, icon: Icon }) => <NavLink key={slug} to={'/hr/' + slug} onClick={onNavigate} className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}><Icon size={17} strokeWidth={1.8} /><span>{title}</span></NavLink>)}
    </div>
  </div>;
}
