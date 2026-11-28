import { Link } from 'react-router-dom';
import { Clock3, ArrowUpRight } from 'lucide-react';
import './hr.css';

export default function HrPlaceholder({ page }) {
  return <div className="data-page hr-page">
    <div className="page-heading"><div><span className="eyebrow">HR &amp; PAYROLL</span><h1>{page.title}</h1><p>{page.description}</p></div></div>
    <div className="hr-placeholder-grid">{page.cards.map(card => <section key={card.title} className="panel hr-placeholder-card">
      <div className="panel-heading"><h2>{card.title}</h2>{card.disabled && <span className="role-pill hr-disabled-badge" aria-label={card.title + ': Disabled'}>Disabled</span>}</div>
      <div className="empty-state"><Clock3 size={25} strokeWidth={1.8} /><b>Coming soon</b><span>{card.description}</span></div>
    </section>)}</div>
    {page.links?.length > 0 && <div className="hr-existing-links"><span className="eyebrow">ALREADY AVAILABLE</span><div>{page.links.map(link => <div className="hr-existing-link" key={link.to + ':' + link.label}><Link className="button button-outline button-sm" to={link.to}>{link.label}<ArrowUpRight size={14} /></Link>{link.hint && <small>{link.hint}</small>}</div>)}</div></div>}
  </div>;
}
