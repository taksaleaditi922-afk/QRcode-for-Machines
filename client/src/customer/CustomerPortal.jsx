import BrandLogo from '../BrandLogo.jsx';
import { useState } from 'react';
import ProductInvoiceDetails from './ProductWarranty.jsx';
import { ResourceLinks } from '../ProductResources.jsx';
﻿import { Link } from 'react-router-dom';
import { Alert, Button, Chip, Paper, Skeleton, TextField } from '@mui/material';
import { ArrowRight, CheckCircle2, ClipboardList, House, LogOut, Package, Phone, Wrench } from 'lucide-react';
import { NewInstallationRequest } from '../InstallationRequests.jsx';
import { brand } from '../brand.js';
import { groupInstallationMachines } from '../installation-groups.js';
import './customer-portal.css';

const finished = ticket => ['Resolved', 'Closed'].includes(ticket.status);
const statusColor = status => ['Resolved', 'Closed'].includes(status) ? 'success' : status === 'In Progress' ? 'warning' : 'default';
const date = value => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : 'Just submitted';

export default function CustomerPortal({ token, account, mobile, setMobile, busy, error, success, location, gpsError, locating, onGps, onLogin, onLogout, onService, children }) {
  const [section, setSection] = useState('');
  const [openedGroup, setOpenedGroup] = useState('');
  const [openedMachine, setOpenedMachine] = useState('');
  const machines = account?.machines || [], tickets = account?.tickets || [];
  const groups = groupInstallationMachines(machines.map(machine => ({ ...machine, model: machine.modelNumber || machine.model })));
  const group = groups.find(item => item.key === openedGroup);
  const machine = group?.machines.find(item => String(item._id) === openedMachine);
  const active = tickets.filter(ticket => !finished(ticket)).length;
  return <div className="company-portal">
    <header className="cp-header"><div className="cp-header-inner"><Link to="/start" className="cp-brand"><BrandLogo /></Link>{token ? <Button size="small" color="inherit" startIcon={<LogOut size={15}/>} onClick={() => { setSection(''); setOpenedGroup(''); setOpenedMachine(''); onLogout(); }}>Sign out</Button> : <Button size="small" color="inherit" onClick={() => setSection('service')}>Customer sign in</Button>}</div></header>
    <main className="cp-main">
      <div className="cp-heading"><div><h1>Customer support</h1></div>{brand.supportPhone && <a className="cp-help" href={'tel:' + brand.supportPhone.replace(/\s/g, '')}><Phone size={17}/><span><small>Need assistance?</small><b>{brand.supportPhone}</b></span></a>}</div>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
      {section && !children && <button type="button" className="text-back cp-home-back" onClick={() => setSection('')}>← Back to customer home</button>}
      {!section && !children ? <div className="cp-home-actions">
        <button type="button" className="cp-home-action" onClick={() => setSection('installation')}>
          <span className="cp-large-icon"><Package size={27} /></span><span><strong>New Installation</strong><small>Get help setting up a new machine.</small></span><ArrowRight size={20} aria-hidden="true" />
        </button>
        <button type="button" className="cp-home-action" onClick={() => setSection('service')}>
          <span className="cp-large-icon"><Wrench size={27} /></span><span><strong>Service Complaint / Existing Machine</strong><small>Request service, view machines or track an existing request.</small></span><ArrowRight size={20} aria-hidden="true" />
        </button>
      </div> : section === 'installation' ? <NewInstallationRequest location={location} gpsError={gpsError} locating={locating} onGps={onGps} /> : !token ? <Paper elevation={0} className="cp-login"><div className="cp-login-intro"><span className="cp-large-icon"><Package size={30}/></span><h2>Support starts here</h2><p>Access equipment details, raise a service request and follow its progress.</p><ul><li><CheckCircle2 size={16}/>Your linked machines</li><li><CheckCircle2 size={16}/>Service requests and tracking</li><li><CheckCircle2 size={16}/>Engineer assignment updates</li></ul></div><form onSubmit={onLogin} className="cp-login-form"><span className="cp-eyebrow">CUSTOMER ACCESS</span><h2>Find your account</h2><p>Use the owner, manager or contact number registered with us.</p><TextField fullWidth size="small" label="Registered contact number" type="tel" autoComplete="tel" required value={mobile} onChange={event => setMobile(event.target.value)} /><Button type="submit" variant="contained" disabled={busy} endIcon={<ArrowRight size={17}/>}>{busy ? 'Checking number...' : 'Continue to my machines'}</Button></form></Paper>
      : children ? <Paper elevation={0} className="cp-request-form">{children}</Paper>
      : !account ? <div className="cp-loading" role="status" aria-label="Loading your machines"><Skeleton height={92}/><Skeleton height={200}/><Skeleton height={160}/></div>
      : <>
        <div className="cp-stats">{[{ label: 'Linked machines', value: machines.length, Icon: Package }, { label: 'Active requests', value: account.ticketSummary?.active ?? active, Icon: ClipboardList }, { label: 'Resolved requests', value: account.ticketSummary?.resolved ?? tickets.filter(finished).length, Icon: CheckCircle2 }].map(({ label, value, Icon }) => <Paper elevation={0} className="cp-stat" key={label}><span><Icon size={19}/></span><div><b>{value}</b><small>{label}</small></div></Paper>)}</div>
        <section className="cp-section">
          <div className="cp-section-heading">
            <div><h2>Your machines</h2><p>Select a machine group to view its details or request service.</p></div>
            <span className="cp-count">{machines.length}</span>
          </div>
          {groups.length ? <ul className="cp-machine-groups" aria-label="Machine groups">
            {groups.map(item => <li key={item.key}>
              <button type="button" className="cp-machine-group" aria-expanded={item.key === openedGroup} onClick={() => {
                const opening = item.key !== openedGroup;
                setOpenedGroup(opening ? item.key : '');
                setOpenedMachine(opening && item.machines.length === 1 ? String(item.machines[0]._id) : '');
              }}>
                <span className="cp-machine-icon"><Package size={22} /></span>
                <strong>{item.productType}</strong>
                {item.model && <small>Model {item.model}</small>}
                <span className="cp-machine-quantity">Quantity {item.machines.length}</span>
              </button>
            </li>)}
          </ul> : <Paper elevation={0} className="cp-empty"><Package size={25}/><h3>No machines linked</h3><p>Contact our team to link your equipment or complete its installation.</p></Paper>}
          {group?.machines.length > 1 && <label className="field-label cp-unit-select">Select a unit to see its details
            <select value={machine ? openedMachine : ''} onChange={event => setOpenedMachine(event.target.value)}>
              <option value="">Choose a unit</option>
              {group.machines.map((unit, index) => <option key={unit._id} value={String(unit._id)}>
                Unit {index + 1}{unit.serialNumber ? ' · Serial ' + unit.serialNumber : ''}
              </option>)}
            </select>
          </label>}
          {machine && <Paper elevation={0} className="cp-machine cp-machine-detail" key={machine._id}>
            <div className="cp-machine-top"><span className="cp-machine-icon"><Package size={23}/></span><Chip size="small" label={machine.coverageStatus === 'AMC' ? 'AMC' : machine.status === 'installed' ? 'Installed' : 'Registered'} variant="outlined"/></div>
            <h3>{machine.productType || 'Machine'}</h3>
            <dl><div><dt>Serial number</dt><dd>{machine.serialNumber || 'Not recorded'}</dd></div><div><dt>Model</dt><dd>{machine.model || 'Not recorded'}</dd></div></dl>
            <ProductInvoiceDetails machine={machine} />
            <ResourceLinks id={machine._id} token={token} customer />
            <Button variant="contained" size="small" endIcon={<ArrowRight size={16}/>} onClick={() => onService(machine)}>Request service</Button>
          </Paper>}
        </section>
        <section className="cp-section"><div className="cp-section-heading"><div><h2>Service requests</h2><p>Track assignments, work in progress and completed service.</p></div><span className="cp-live"><span/>Updates every 15 seconds</span></div><Paper elevation={0} className="cp-tickets">{tickets.length ? tickets.map(ticket => <article className="cp-ticket" key={ticket.ticketNumber}><span className="cp-ticket-icon"><Wrench size={18}/></span><div className="cp-ticket-info"><b>{ticket.issueCategory || 'Service request'}</b><small>{ticket.ticketNumber} <span>·</span> {date(ticket.createdAt)}</small>{ticket.assignedEngineer?.name && <small>Engineer: {ticket.assignedEngineer.name}</small>}</div><Chip size="small" label={ticket.status} color={statusColor(ticket.status)}/><Button variant="outlined" size="small" component={Link} to={'/track/' + encodeURIComponent(ticket.ticketNumber)} endIcon={<ArrowRight size={15}/>}>Track request</Button></article>) : <div className="cp-empty"><ClipboardList size={25}/><h3>No service requests</h3><p>Select a machine above to request service.</p></div>}</Paper></section>
      </>}
      {!children && <nav className="cp-mobile-nav" aria-label="Customer navigation">
        {[['', 'Home', House], ['installation', 'Installation', Package], ['service', 'Service', Wrench]].map(([key, label, Icon]) => (
          <button key={label} type="button" aria-current={section === key ? 'page' : undefined} onClick={() => {
            setSection(key);
            window.scrollTo({ top: 0 });
          }}><Icon size={19} aria-hidden="true" />{label}</button>
        ))}
      </nav>}
      <footer className="cp-footer"><span>{brand.name} <span>·</span> Customer care</span><nav aria-label="Staff access"><Link to="/login">Staff sign in</Link><Link to="/engineer/installation">Engineer workspace</Link><Link to="/sales/login">Sales sign in</Link></nav></footer>
    </main>
  </div>;
}
