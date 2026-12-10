import ReportEvidence from './ReportEvidence.jsx';
import BrandLogo from './BrandLogo.jsx';
import { InstallationRequestsAdmin } from './InstallationRequests.jsx';
import ProductInvoiceDetails from './customer/ProductWarranty.jsx';
import { CommissioningCertificate, newCertificate, SavedCommissioningCertificate } from './CommissioningCertificate.jsx';
import { InstallationLists, ResourceLinks, uploadResource } from './ProductResources.jsx';
import EngineerServiceReport from './EngineerServiceReport.jsx';
import { loadTrackedTicket } from './ticket-tracking.js';
import MobileAdminNav from './components/MobileAdminNav.jsx';
import { createRequestId } from './request-id.js';
import { signInForInstallation, openInstallationSession } from './engineer-installation-login.js';
import { Fragment } from 'react';
import HrSidebar from './features/hr/HrSidebar.jsx';
import HrRoutes from './features/hr/HrRoutes.jsx';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button as MuiButton } from '@mui/material';
import CustomerVisitReport from './CustomerVisitReport.jsx';
import ServiceReports, { ServiceReportDetails } from './ServiceReports.jsx';
import { BusinessDashboard, ServiceDashboard } from './BusinessDashboard.jsx';
import Masters from './Masters.jsx';
import CompanyEntry, { CompanyQr } from './CompanyEntry.jsx';
import CustomerCategories from './CustomerCategories.jsx';
import EngineerMenu from './EngineerMenu.jsx';
import { captureLocation } from './location.js';
import ServiceTicketForm from './ServiceTicketForm.jsx';
import EmployeeDeleteButton from './EmployeeDeleteButton.jsx';
import { ticketProductText } from './ticket-products.js';
import { hasInstallationLocation, installationCustomerLocation } from './installation-form.js';
import CustomerVerification from './qr/CustomerVerification.jsx';
import ScanDetails from './qr/ScanDetails.jsx';
import CustomerAccount from './CustomerAccount.jsx';
import { loginDestination, staffSession, safeReturnTo } from './qr/scan-session.js';
import QRScanPage from './qr/QRScanPage.jsx';
import CustomersPage from './CustomersPage.jsx';
import FieldAppShell from './FieldAppShell.jsx';
import AdminAttendance from './AdminAttendance.jsx';
import AdminClaimNotifications from './ClaimNotifications.jsx';
import FinanceWorkspace from './FinanceWorkspace.jsx';
import FieldPortal, { SalesLogin } from './FieldPortal.jsx';
import SalesWorkspace from './SalesWorkspace.jsx';
import { lazy, Suspense, useEffect } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, BadgeCheck, Bell, Camera, Check, ChevronDown, CircleHelp, ClipboardList, Download, Factory, FileSpreadsheet, FileText, Gauge, LifeBuoy, LoaderCircle, LogOut, MapPin, Menu, Moon, Plus, QrCode, Search, ShieldCheck, Smartphone, Trash2, Users, Wrench, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { downloadFile, request, uploadImage, uploadInvoice } from './api.js';
import { brand } from './brand.js';
import { useCallback, useMemo, useRef, useState } from 'react';

const Dashboard = lazy(() => Promise.resolve({ default: AdminApp }));
const ticketDate = value => value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '?';
const ticketTime = value => value ? new Date(value).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }) : '?';
const machineCodePattern = /^[a-z\d]+$/i;

function Brand({ light = false }) {
  return <div className="brand"><BrandLogo plaque={light} /></div>;
}

function PageLoader() { return <div className="page-loader"><LoaderCircle className="spin" size={28} /><span>Preparing your workspace…</span></div>; }

export default function App() {
  useEffect(() => {
    document.title = `${brand.name} — Machine Care`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', `${brand.name} — equipment installation and service support.`);
  }, []);
  return <Suspense fallback={<PageLoader />}><Routes>
    <Route path="/" element={<Navigate to="/login" replace />} />
    <Route path="/start" element={<CompanyEntry />} />
    <Route path="/app" element={<CustomerAppHome />} />
    <Route path="/login" element={<Login />} />
    <Route path="/report-evidence/:type/:id/:kind" element={<ReportEvidence />} />
    <Route path="/q/:code" element={<QRScanPage />} />
    <Route path="/sales/login" element={<SalesLogin />} />
    <Route path="/sales" element={<FieldPortal />} />
    <Route path="/sales/quotations/*" element={<FieldPortal quotations />} />
    <Route path="/sales/payments" element={<FieldPortal payments />} />
    <Route path="/sales/documents" element={<FieldPortal documents />} />
    <Route path="/sales/history" element={<FieldPortal history />} />
    <Route path="/engineer/history" element={<FieldPortal engineer history />} />
    <Route path="/engineer/documents" element={<FieldPortal engineer documents />} />
    <Route path="/sales/nearby" element={<FieldPortal nearby />} />
    <Route path="/engineer/nearby" element={<Navigate to="/engineer" replace />} />
    <Route path="/sales/expenses" element={<FieldPortal expenses />} />
    <Route path="/engineer/customers" element={<FieldPortal engineer />} />
    <Route path="/engineer/product-resources" element={<FieldPortal engineer productResources />} />
    <Route path="/engineer/installation" element={<FieldPortal engineer installation />} />
    <Route path="/engineer/assignments" element={<FieldPortal engineer assignments />} />
    <Route path="/engineer/attendance" element={<FieldPortal engineer attendance />} />
    <Route path="/sales/attendance" element={<FieldPortal attendance />} />
    <Route path="/engineer/expenses" element={<FieldPortal engineer expenses />} />
    <Route path="/m/:machineCode" element={<MachinePage />} />
    <Route path="/m/:machineCode/customer" element={<MachinePage customerPortal />} />
    <Route path="/m/:machineCode/engineer" element={<MachinePage engineerPortal />} />
    <Route path="/engineer" element={<EngineerTicketPortal />} />
    <Route path="/engineer/login" element={<EngineerTicketPortal key="engineer-login" requireSignIn />} />
    <Route path="/engineer/:machineCode" element={<MachinePage engineerPortal />} />
    <Route path="/track/:ticketNumber" element={<TicketTracker />} />
    <Route path="/admin/*" element={<Dashboard />} />
    <Route path="/hr/*" element={<Dashboard />} />
    <Route path="*" element={<NotFound />} />
  </Routes></Suspense>;
}

function CustomerAppHome() {
  const navigate = useNavigate();
  const [machineCode, setMachineCode] = useState('');
  const [error, setError] = useState('');
  const [installPrompt, setInstallPrompt] = useState(null);
  useEffect(() => {
    function handleInstallPrompt(event) {
      event.preventDefault();
      setInstallPrompt(event);
    }
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
  }, []);
  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }
  function openMachine(event) {
    event.preventDefault();
    const code = machineCode.trim();
    if (!machineCodePattern.test(code)) {
      setError('Enter the machine code printed below its QR code.');
      return;
    }
    navigate(`/m/${encodeURIComponent(code.toUpperCase())}`);
  }
  return <PublicShell label="CUSTOMER APP">
    <div className="public-intro"><span className="eyebrow">VE R MOBILITY SOLUTIONS</span><h1>Expert care for<br /><em>every machine.</em></h1><p>From installation to after-sales service, we keep your workshop equipment ready to work.</p></div>
    <div className="public-card">
      <form className="form-stack compact" onSubmit={openMachine}>
        <label className="field-label">Open your machine<input value={machineCode} onChange={(event) => { setMachineCode(event.target.value); setError(''); }} autoCapitalize="characters" autoComplete="off" placeholder="Enter machine code" required aria-describedby={error ? 'machine-code-error' : undefined} /></label>
        {error && <div id="machine-code-error" className="alert-error" role="alert">{error}</div>}
        <button className="button button-primary button-full"><QrCode size={17} /> Continue to machine care <ArrowRight size={16} /></button>
      </form>
      <nav className="portal-login-links"><Link to="/login">Admin login</Link><Link to="/sales/login">Salesperson login</Link><Link to="/engineer/login">Engineer login</Link></nav><div className="privacy-note"><Smartphone size={15} /> Scanning your machine's QR code opens its customer care page directly.</div>
      {installPrompt
        ? <button type="button" className="button button-soft button-full" onClick={installApp}>Install customer app</button>
        : <p className="muted install-hint">To add this app to your home screen, use your browser menu and choose “Install app” or “Add to Home Screen”.</p>}
    </div>
  </PublicShell>;
}

function Login() {
  const navigate = useNavigate();
  const sessionExpired = new URLSearchParams(useLocation().search).has('expired');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useForm({ defaultValues: { email: '', password: '' } });
  async function submit(values) {
    setBusy(true); setError('');
    try {
      const data = await request('/auth/login', { method: 'POST', body: JSON.stringify(values) });
      localStorage.setItem('nexus-token', data.token);
      localStorage.setItem('nexus-user', JSON.stringify(data.user));
      localStorage.setItem('vr1-active-role', data.user.role); navigate(loginDestination('/admin'));
    } catch (exception) { setError(exception.message); } finally { setBusy(false); }
  }
  return <main className="login-page">
    <section className="login-visual">
      <Brand light />
      <div className="visual-copy"><span className="eyebrow">Equipment support</span><h1>Keeping your workshop moving.</h1><p>Expert installation and dependable after-sales care for the equipment your business relies on.</p></div>
    </section>
    <section className="login-side">
      <div className="mobile-brand"><Brand /></div>
      <div className="login-card"><span className="eyebrow">Team portal</span><h2>Welcome back</h2><p className="muted">Sign in to manage sales, service and installations.</p>
        <nav className="portal-login-links"><Link to="/sales/login">Salesperson login</Link><Link to="/engineer/login">Engineer login</Link></nav><form onSubmit={form.handleSubmit(submit)} className="form-stack">
          <label className="field-label">Work email<input {...form.register('email', { required: 'Enter your work email.' })} type="email" autoComplete="username" placeholder="you@company.com" /><small className="field-error">{form.formState.errors.email?.message}</small></label>
          <label className="field-label">Password<input {...form.register('password', { required: 'Enter your password.' })} type="password" autoComplete="current-password" placeholder="Your password" /><small className="field-error">{form.formState.errors.password?.message}</small></label>
          {sessionExpired && !error && <div className="info-note" role="status">Your session expired. Sign in to reopen your dashboard.</div>}
          {error && <div className="alert-error">{error}</div>}
          <button className="button button-primary button-full" disabled={busy}>{busy ? <LoaderCircle size={17} className="spin" /> : 'Sign in to workspace'} {!busy && <ArrowRight size={17} />}</button>
        </form><div className="secure-note"><ShieldCheck size={14} /> Secure, role-based access for your team</div>
      </div>
      <div className="login-footer"><span>© 2026 {brand.name}</span>{brand.supportEmail && <a href={`mailto:${brand.supportEmail}`}>Need help signing in?</a>}</div>
    </section>
  </main>;
}

function EngineerTicketPortal({ requireSignIn = false }) {
  const selectedServiceTicket = new URLSearchParams(useLocation().search).get('ticket');
  const navigate = useNavigate(); const returnTo = safeReturnTo(new URLSearchParams(window.location.search).get('returnTo'));
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [engineer, setEngineer] = useState(() => {
    if (requireSignIn) return null;
    try { return JSON.parse(localStorage.getItem('engineer-user')); } catch { return null; }
  });
  const [token, setToken] = useState(() => requireSignIn ? '' : localStorage.getItem('engineer-token') || '');
  const [verifiedToken, setVerifiedToken] = useState('');
  const verifiedEngineer = Boolean(token && verifiedToken === token);
  const [tickets, setTickets] = useState([]);
  const [notes, setNotes] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const loadTickets = useCallback(async (authToken) => {
    const data = await request('/engineer/tickets', { headers: { Authorization: `Bearer ${authToken}` } });
    setTickets(data.items); setVerifiedToken(authToken);
  }, []);

  useEffect(() => {
    if (!token) return;
    loadTickets(token).catch((exception) => {
      setError(exception.message);
      setVerifiedToken('');
      if ([401, 403].includes(exception.status) || exception.message.includes('session has expired') || exception.message.includes('Sign in')) {
        localStorage.removeItem('engineer-token');
        localStorage.removeItem('engineer-user');
        setToken('');
        setEngineer(null); setTickets([]);
      }
    });
  }, [token, loadTickets]);
  useEffect(() => {
    if (!token) return;
    const refresh = () => loadTickets(token).catch(() => {});
    const timer = setInterval(refresh, 15000); window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [token, loadTickets]);

  useEffect(() => {
    if (!token || !returnTo) return;
    const c = new AbortController();
    request('/field/session', { headers: { Authorization: `Bearer ${token}` }, signal: c.signal }).then(data => { if (data.user.role === 'engineer') navigate(returnTo, { replace: true }); }).catch(() => {});
    return () => c.abort();
  }, [token, returnTo, navigate]);
  useEffect(() => {
    if (selectedServiceTicket && tickets.length) document.getElementById('service-ticket-' + selectedServiceTicket)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [selectedServiceTicket, tickets.length]);
  async function signInEngineer(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const data = await request('/auth/engineer/login', { method: 'POST', body: JSON.stringify({ mobile, password }) });
      localStorage.setItem('engineer-token', data.token);
      localStorage.setItem('engineer-user', JSON.stringify(data.user));
      setEngineer(data.user);
      setToken(data.token);
      localStorage.setItem('vr1-active-role', 'engineer');
      if (returnTo || requireSignIn) navigate(returnTo || '/engineer', { replace: true });
      setPassword('');
      setNotice('');
    } catch (exception) { setError(exception.message); }
    finally { setBusy(false); }
  }

  async function updateStatus(ticket, status) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/engineer/tickets/${ticket._id}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status, note: notes[ticket._id] || '' })
      });
      await loadTickets(token);
      setNotes((current) => ({ ...current, [ticket._id]: '' }));
      setNotice(`${ticket.ticketNumber} marked ${status.toLowerCase()}.`);
    } catch (exception) { setError(exception.message); }
    finally { setBusy(false); }
  }

  async function submitServiceReport(ticket, values) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/engineer/tickets/${ticket._id}/report`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(values) });
      await loadTickets(token);
      setNotice(values.outcome === 'Resolved' ? `${ticket.ticketNumber} report saved and ticket resolved.` : `${ticket.ticketNumber} service report saved.`);
      return true;
    } catch (exception) { setError(exception.message); return false; }
    finally { setBusy(false); }
  }

  function signOut() {
    localStorage.removeItem('engineer-token');
    localStorage.removeItem('engineer-user');
    setToken(''); setEngineer(null); setTickets([]); setPassword(''); setNotice('You have signed out.');
  }

  return <FieldAppShell role="engineer" user={verifiedEngineer ? engineer : null} active="jobs" onLogout={token ? signOut : undefined} hideNavigation={!verifiedEngineer}>
    <div className="staff-welcome"><span className="eyebrow">{token ? `HELLO, ${engineer?.name?.split(' ')[0]?.toUpperCase() || 'ENGINEER'}` : 'ENGINEER SIGN IN'}</span><h1>{token ? 'Let’s get to work.' : 'Your field workspace.'}</h1><p>{token ? 'Your assigned jobs and expense claims, ready wherever work takes you.' : 'Sign in to manage your service calls and expense claims.'}</p>{token && <div className="staff-job-summary"><span>{tickets.filter(t => !['Resolved', 'Closed'].includes(t.status)).length} active jobs</span><span>{tickets.filter(t => ['Resolved', 'Closed'].includes(t.status)).length} completed</span></div>}</div>
    <div className="public-card engineer-ticket-card">
      {!token ? <form className="form-stack compact" onSubmit={signInEngineer}>
        <div className="flow-heading"><span className="step-counter">ENGINEER VERIFICATION</span><strong>Sign in to your assignments</strong></div>
        <label className="field-label">Engineer mobile number<input value={mobile} onChange={(event) => setMobile(event.target.value)} inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210" required /></label>
        <label className="field-label">Password<input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete="current-password" required /></label>
        {error && <div className="alert-error" role="alert">{error}</div>}
        {notice && <div className="info-note" role="status">{notice}</div>}
        <button className="button button-primary button-full" disabled={busy || !mobile.trim() || !password}>{busy ? 'Signing in…' : 'Sign in as engineer'} <ArrowRight size={16} /></button>
      </form> : !verifiedEngineer ? <PageLoader /> : <div className="engineer-ticket-list">

        {error && <div className="alert-error" role="alert">{error}</div>}
        {notice && <div className="info-note" role="status">{notice}</div>}
        {!tickets.length ? <div className="empty-state"><ClipboardList size={25} /><b>No assigned requests</b><span>New service calls assigned to you will appear here.</span></div> : tickets.map((ticket) => <article className="engineer-ticket" id={'service-ticket-' + ticket.ticketNumber} key={ticket._id}>
          <div className="engineer-ticket-meta"><b>{ticket.ticketNumber}</b><StatusPill status={ticket.status} /></div>
          <h3>{ticket.issueCategory}{ticket.priority === 'High' ? ' · High priority' : ''}</h3>
          <p>{ticket.description}</p>
          {ticket.hasComplaintVideo && <button type="button" className="button button-outline button-sm" onClick={() => downloadFile('/tickets/' + ticket._id + '/video', 'service-complaint', { headers: { Authorization: 'Bearer ' + token } }).catch(error => setError(error.message))}>Download complaint video</button>}
          <div className="engineer-ticket-machine"><b>{ticketProductText(ticket, 'productName')}</b><span>Product no.: {ticketProductText(ticket, 'productNumber')} · Model: {ticketProductText(ticket, 'model')}</span><span>Customer: {ticket.customer?.name || '—'} · {ticket.customer?.mobile || '—'}</span></div>
          {ticket.status !== 'Resolved' && ticket.status !== 'Closed' ? <>
            {ticket.status !== 'In Progress' && <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => updateStatus(ticket, 'In Progress')}>Start work</button>}
            <EngineerServiceReport key={ticket._id} ticket={ticket} token={token} busy={busy} onSubmit={values => submitServiceReport(ticket, values)} />
          </> : ticket.serviceReport && <ServiceReportDetails report={ticket.serviceReport} />}

        </article>)}
      </div>}
    </div>
  </FieldAppShell>;
}

function PublicShell({ children, label = 'MACHINE SUPPORT', machineView = false }) {
  return <div className={machineView ? "public-page machine-view" : "public-page"}><header className="public-header"><Brand /><span className="header-label"><span className="online-dot" />{label}</span></header>{children}<footer className="public-footer">{brand.supportPhone ? <>Need a hand? <a href={`tel:${brand.supportPhone.replace(/\s/g, '')}`}>{brand.supportPhone}</a></> : <span>For assistance, contact your machine supplier.</span>}<span> · &nbsp;{brand.name}</span></footer></div>;
}

function MachinePage({ engineerPortal = false, customerPortal = false }) {
  const { machineCode } = useParams();
  const navigate = useNavigate();
  const [machine, setMachine] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [ownSession, setOwnSession] = useState(() => ({ code: machineCode, token: localStorage.getItem(`machine:${machineCode}`) }));
  const ownToken = ownSession.code === machineCode ? ownSession.token : localStorage.getItem(`machine:${machineCode}`);
  const setOwnToken = token => setOwnSession({ code: machineCode, token });
  const staff = customerPortal ? null : staffSession(); const authToken = staff?.token || ownToken;
  useEffect(() => {
    setError(''); setMachine(null);
    if (!authToken) { setLoading(false); return; }
    const c = new AbortController(); setLoading(true);
    request(`/machines/lookup/${encodeURIComponent(machineCode)}`, { headers: { Authorization: `Bearer ${authToken}` }, signal: c.signal }).then(setMachine).catch(e => {
      if (c.signal.aborted) return;
      if (staff?.role === 'engineer' && e.code === 'INSTALLATION_ASSIGNED_ELSEWHERE') {
        navigate('/engineer/assignments', { replace: true, state: { notice: 'That installation is assigned to another engineer. Your own workspace is open.' } });
        return;
      }
      if (e.status === 401 || e.status === 403) {
        if (staff && e.status === 401) localStorage.removeItem(staff.prefix + '-token');
        localStorage.removeItem(`machine:${machineCode}`); setOwnToken('');
      }
      setError(e.message);
    }).finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [machineCode, customerPortal, engineerPortal, authToken]);
  if (!authToken && engineerPortal) return <PublicShell label="ENGINEER INSTALLATION" machineView><div className="public-card machine-card"><EngineerFlow machine={{ machineCode: machineCode.toUpperCase() }} /></div></PublicShell>;
  if (!authToken) return <PublicShell label="VERIFY QR ACCESS"><div className="public-card machine-card">{error && <div className="alert-error">{error}</div>}<CustomerVerification code={machineCode} legacy onVerified={token => { localStorage.setItem(`machine:${machineCode}`, token); setOwnToken(token); setError(''); }} /></div></PublicShell>;  if (loading || !error && (!machine || machine.machine.machineCode !== machineCode.toUpperCase())) return <PublicShell><div className="public-card center"><PageLoader /></div></PublicShell>;
  if (error) return <PublicShell label="QR CODE HELP"><div className="public-card center"><span className="error-icon"><QrCode size={26} /></span><span className="eyebrow">QR CODE NOT RECOGNIZED</span><h2>We couldn't find this machine</h2><p className="muted">{error}</p>{brand.supportEmail ? <a className="button button-outline" href={`mailto:${brand.supportEmail}`}><CircleHelp size={17} /> Contact support</a> : <p className="muted">Check the code or contact your machine supplier.</p>}</div></PublicShell>;
  const { machine: item, installation, customer } = machine;
  const portalLabel = engineerPortal ? 'ENGINEER INSTALLATION' : customerPortal ? 'CUSTOMER CARE' : 'MACHINE PORTALS';
  const portalContent = !engineerPortal && staff && machine.details
    ? <ScanDetails data={machine.details} />
    : !engineerPortal && staff && !customerPortal
    ? <PortalChoice machine={item} />
    : engineerPortal
    ? item.status === 'generated'
      ? <EngineerFlow machine={item} />
      : <div className="flow-wrap"><div className="flow-heading"><span className="step-counter">ENGINEER PORTAL</span><strong>Installation already completed</strong></div><p className="muted">This machine has already been installed. The customer can use the QR code on the machine for registration and service support.</p></div>
    : item.status === 'registered'
      ? <CustomerHome machine={item} customer={customer} installation={installation} />
      : item.status === 'installed'
        ? <RegistrationFlow machine={item} installation={installation} enrollmentToken={ownToken} onRegistered={(registeredCustomer) => { setOwnToken(localStorage.getItem(`machine:${machineCode}`)); setMachine((current) => ({ ...current, machine: { ...current.machine, status: 'registered' }, customer: registeredCustomer })); }} />
        : <div className="flow-wrap"><div className="flow-heading"><span className="step-counter">CUSTOMER CARE</span><strong>Your machine is getting ready</strong></div><p className="muted">Our installation team will finish setting up this machine before customer registration is available.</p>{brand.supportPhone ? <a className="button button-outline button-full" href={`tel:${brand.supportPhone.replace(/\s/g, '')}`}><CircleHelp size={17} /> Contact support</a> : <p className="muted">For help, contact your machine supplier.</p>}</div>;
  return <PublicShell label={portalLabel} machineView>

    <div className="public-intro"><span className="eyebrow">YOUR EQUIPMENT, CONNECTED</span><h1>Machine care,<br /><em>made simple.</em></h1><p>{!staff && !engineerPortal ? <>{item.productType || 'Equipment'} · Product no.: <b>{item.serialNumber || 'Not recorded'}</b></> : <>Machine <b>{item.machineCode}</b>{item.model ? ` · ${item.model}` : ''}</>}</p></div>
    <div className="public-card machine-card">
      <div className="machine-card-head"><span className="machine-icon"><Factory size={20} /></span><span><small>YOUR MACHINE</small><strong>{item.productType || 'Equipment'}{(staff || engineerPortal) && item.model ? ` · ${item.model}` : ''}</strong></span><StatusPill status={item.status} /></div>
      {portalContent}
    </div>
    {!engineerPortal && !staff && ownToken && item.status === 'registered' && <div className="public-card machine-card"><CustomerAccount token={ownToken} /></div>}
    <div className="privacy-note"><ShieldCheck size={15} /> Your information is securely shared with our support team.</div>
  </PublicShell>;
}

function StatusPill({ status }) {
  const text = { generated: 'Awaiting install', installed: 'Ready to register', registered: 'Registered', Open: 'Open', Assigned: 'Assigned', 'In Progress': 'In progress', Resolved: 'Resolved', Closed: 'Closed' }[status] || status;
  return <span className={`status-pill ${String(status).toLowerCase().replaceAll(' ', '-')}`}><i />{text}</span>;
}

function PortalChoice({ machine }) {
  return <div className="portal-choice">
    <div className="flow-heading"><span className="step-counter">WELCOME</span><strong>Choose your portal</strong></div>
    <p className="muted">Select how you want to continue for this machine.</p>
    <div className="portal-choice-grid">
      <Link className="portal-choice-card engineer-choice" to={`/m/${encodeURIComponent(machine.machineCode)}/engineer`}>
        <span className="portal-choice-icon"><Wrench size={20} /></span>
        <span><strong>Engineer</strong><small>Verify and record the machine installation.</small></span>
        <ArrowRight size={18} />
      </Link>
      <Link className="portal-choice-card customer-choice" to={`/m/${encodeURIComponent(machine.machineCode)}/customer`}>
        <span className="portal-choice-icon"><Smartphone size={20} /></span>
        <span><strong>Customer</strong><small>Register your machine or request service.</small></span>
        <ArrowRight size={18} />
      </Link>
    </div>
  </div>;
}

function Success({ title, text, reference, action }) {
  return <div className="success-panel"><span className="success-check"><Check size={25} /></span><h3>{title}</h3><p>{text}</p>{reference && <div className="reference-box"><small>REFERENCE NUMBER</small><strong>{reference}</strong></div>}{action}</div>;
}

function EngineerFlow({ machine }) {
  const navigate = useNavigate();
  const [locationNotice, setLocationNotice] = useState('');
  const [linkedCustomer, setLinkedCustomer] = useState(null);
  const [stage, setStage] = useState(() => localStorage.getItem('engineer-token') ? 'resuming' : 'verify');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const [done, setDone] = useState(null);
  const [installationPhoto, setInstallationPhoto] = useState(null);
  const [invoiceFile, setInvoiceFile] = useState(null);
  const [proofFile, setProofFile] = useState(null);
  const [extendedWarranty, setExtendedWarranty] = useState('');
  const [installationMachine, setInstallationMachine] = useState(machine);
  const [signatures, setSignatures] = useState({ engineerSignature: [], customerSignature: [] });
  const [certificateScan, setCertificateScan] = useState(null);
  const certificateSection = useRef(null);
  const form = useForm({ defaultValues: { certificate: newCertificate(), mobile: '', password: '', invoiceNumber: machine.invoiceNumber || '', invoiceDate: machine.invoiceDate?.slice(0,10) || '', serialNumber: machine.serialNumber || '', productType: machine.productType || '', model: machine.model || '', installationDate: new Date().toISOString().slice(0, 10), siteAddress: '', customerName: '', customerMobile: '', engineerRemark: '', commissioningNotes: '', reportType: 'Installation', reportText: '', trainingRecipientName: '', trainingRecipientMobile: '', managerSameAsOwner: false, managerName: '', managerMobile: '', ownerName: '', ownerMobile: '', mechanicName: '', mechanicMobile: '', state: '', district: '', city: '', pinCode: '', latitude: '', longitude: '' } });
  const managerSameAsOwner = form.watch('managerSameAsOwner');
  const ownerName = form.watch('ownerName'), ownerMobile = form.watch('ownerMobile');
  useEffect(() => { if (managerSameAsOwner) { if (form.getValues('managerName') !== ownerName) form.setValue('managerName', ownerName || '', { shouldDirty: true, shouldValidate: true }); if (form.getValues('managerMobile') !== ownerMobile) form.setValue('managerMobile', ownerMobile || '', { shouldDirty: true, shouldValidate: true }); } }, [managerSameAsOwner, ownerName, ownerMobile, form]);
  const progress = stage === 'verify' ? 33 : stage === 'details' ? 66 : 100;
  function showInstallation(lookup, sessionToken) {
    const customer = lookup.linkedCustomer;
    setInstallationMachine(lookup.machine);
    setLinkedCustomer(customer || null);
    form.reset({ ...form.getValues(), ...installationCustomerLocation(customer, form.getValues()), password: '', invoiceNumber: lookup.machine.invoiceNumber || '', invoiceDate: lookup.machine.invoiceDate?.slice(0,10) || '', serialNumber: lookup.machine.serialNumber || '', productType: lookup.machine.productType || '', model: lookup.machine.model || '', customerName: customer?.name || '', customerMobile: customer?.mobile || '', ownerName: customer?.ownerName || '', ownerMobile: customer?.ownerMobile || '', managerSameAsOwner: Boolean(customer?.managerSameAsOwner), managerName: customer?.managerName || '', managerMobile: customer?.managerMobile || '' });
    setLocationNotice(hasInstallationLocation(installationCustomerLocation(customer, form.getValues())) ? 'Using the saved customer location. Edit only if the installation site has changed.' : 'No customer coordinates saved. Capture GPS or enter the installation location.');
    setToken(sessionToken); setStage('details');
  }
  useEffect(() => {
    const savedToken = localStorage.getItem('engineer-token');
    if (!savedToken) return;
    let active = true;
    setStage('resuming');
    openInstallationSession(request, savedToken, machine.machineCode).then(lookup => {
      if (active) showInstallation(lookup, savedToken);
    }).catch(exception => {
      if (!active) return;
      if (exception.status === 401) {
        localStorage.removeItem('engineer-token'); localStorage.removeItem('engineer-user');
        setStage('verify'); setError('Your session has expired. Please sign in again.');
      } else if (exception.status === 404 || exception.code === 'INSTALLATION_ASSIGNED_ELSEWHERE') {
        navigate('/engineer/assignments', { replace: true, state: exception.code ? { notice: 'That installation is assigned to another engineer. Your own workspace is open.' } : undefined });
      } else {
        setStage('blocked'); setError(exception.message);
      }
    });
    return () => { active = false; };
  }, [machine.machineCode]);
  async function verify(values) {
    setBusy(true); setError('');
    try {
      const { session: data, lookup, reason } = await signInForInstallation(request, { mobile: values.mobile, password: values.password }, machine.machineCode);
      localStorage.setItem('vr1-active-role', 'engineer');
      localStorage.setItem('engineer-token', data.token);
      localStorage.setItem('engineer-user', JSON.stringify(data.user));
      if (!lookup) {
        navigate('/engineer/assignments', { replace: true, state: reason ? { notice: 'That installation is assigned to another engineer. Your own workspace is open.' } : undefined });
        return;
      }
      if (lookup.machine.status !== 'generated') throw new Error('Installation is already recorded for this machine.');
      await request('/engineer/installation/start', { method: 'POST', headers: { Authorization: 'Bearer ' + data.token }, body: JSON.stringify({ machineCode: machine.machineCode }) });
      showInstallation(lookup, data.token); localStorage.setItem('vr1-active-role', 'engineer'); localStorage.setItem('engineer-token', data.token); localStorage.setItem('engineer-user', JSON.stringify(data.user));
    }
    catch (exception) { if (exception.code === 'INSTALLATION_ASSIGNED_ELSEWHERE') navigate('/engineer/assignments', { replace: true, state: { notice: 'That installation is assigned to another engineer. Your own workspace is open.' } }); else setError(exception.message); } finally { setBusy(false); }
  }
  async function install(values) {
    if (!installationPhoto) { setError('Add the required installation photo before completing the installation.'); return; }
    if (typeof installationMachine.extendedWarranty !== 'boolean' && extendedWarranty === 'yes' && !proofFile) { setError('Upload a photo as extended warranty proof.'); return; }
    setBusy(true); setError('');
    try {
      const [uploadedInstallationPhoto, invoiceCopy, warrantyProof, hardcopy] = await Promise.all([
        uploadImage(installationPhoto, token),
        invoiceFile ? uploadInvoice(invoiceFile, token) : Promise.resolve(null),
        typeof installationMachine.extendedWarranty !== 'boolean' && extendedWarranty === 'yes' ? uploadResource(proofFile, '/uploads/warranty-proof', token) : null,
        certificateScan ? uploadResource(certificateScan, '/uploads/warranty-proof', token) : null
      ]);
      const payload = {
        ...values,
        reportType: 'Installation',
        certificate: installationMachine.certificateRequired ? { ...values.certificate, ...signatures, hardcopy: hardcopy?.file } : undefined,
        machineCode: machine.machineCode,
        location: { latitude: Number(values.latitude), longitude: Number(values.longitude) },
        installationPhoto: uploadedInstallationPhoto,
        extendedWarranty: typeof installationMachine.extendedWarranty === 'boolean' ? installationMachine.extendedWarranty : extendedWarranty === 'yes',
        extendedWarrantyProof: warrantyProof?.file,
        invoiceCopy: invoiceCopy || undefined,
        photos: [uploadedInstallationPhoto],
        checklist: ['Machine mounted securely', 'Electrical connections checked', 'Safety guards verified', 'Test run completed'].map((label) => ({ label, complete: true }))
      };
      const data = await request('/installations', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
      setDone(data.reference); localStorage.removeItem(`install:${machine.machineCode}`);
    } catch (exception) { setError(exception.message); } finally { setBusy(false); }
  }
  async function prepareInstallationSubmit(event) {
    event.preventDefault();
    if (busy) return;
    if (!hasInstallationLocation(form.getValues())) {
      await captureInstallationLocation();
      if (!hasInstallationLocation(form.getValues())) return;
    }
    await form.handleSubmit(install, () => setError('Complete the required installation fields, certificate, photo and remarks.'))(event);
  }
  async function captureInstallationLocation() {
    setBusy(true); setError(''); setLocationNotice('');
    try {
      const { latitude, longitude } = await captureLocation();
      form.setValue('latitude', latitude, { shouldValidate: true, shouldDirty: true });
      form.setValue('longitude', longitude, { shouldValidate: true, shouldDirty: true });
      setLocationNotice('GPS captured. Looking up the address…');
      try {
        const address = await request('/field/location/reverse?' + new URLSearchParams({ latitude, longitude }), { headers: { Authorization: 'Bearer ' + token } });
        for (const key of ['state', 'district', 'city', 'pinCode']) if (address[key]) form.setValue(key, address[key], { shouldValidate: true, shouldDirty: true });
        if (address.address) form.setValue('siteAddress', address.address, { shouldValidate: true, shouldDirty: true });
        setLocationNotice('GPS and available address details filled. Please verify before submitting.');
      } catch (e) { setLocationNotice('GPS coordinates captured.'); setError('Address lookup failed: ' + e.message + ' Enter state, district, city and PIN code manually or retry.'); }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    const key = `install:${machine.machineCode}`;
    const subscription = form.watch((values) => localStorage.setItem(key, JSON.stringify(values)));
    const saved = localStorage.getItem(key);
    if (saved) { try { const draft = JSON.parse(saved); const defaults = form.getValues(); form.reset({ ...defaults, ...draft, certificate: { ...defaults.certificate, ...draft.certificate, commissioningTime: draft.certificate?.commissioningTime || defaults.certificate.commissioningTime } }); } catch { localStorage.removeItem(key); } }
    return () => subscription.unsubscribe();
  }, [machine.machineCode, form]);
  if (stage === 'resuming') return <div role="status"><PageLoader /><p className="muted">Opening your installation...</p></div>;
  if (stage === 'blocked') return <div className="flow-wrap"><div className="alert-error" role="alert">{error}</div><Link className="button button-outline" to="/engineer/assignments">Back to assigned installations</Link></div>;
  if (stage !== 'verify' && installationMachine.canSubmitInstallation === false) return <div className="flow-wrap"><p className="info-note">Installation submission is disabled for this account.</p><Link to="/engineer/assignments">Back to assigned installations</Link></div>;
  if (done) return <><div className="installation-menu-bar"><EngineerMenu /></div><Success title="Installation complete" text="The machine is installed and ready for customer registration. You can now open other sections from the menu." reference={done} /></>;
  return <div className="flow-wrap">{token && stage !== 'verify' && <p className="info-note" role="status">Complete and submit this installation to unlock Attendance, Expense claims and My jobs.</p>}<div className="flow-heading"><span className="step-counter">STEP {stage === 'verify' ? '01' : '02'} OF 02</span><strong>{stage === 'verify' ? 'Engineer verification' : 'Installation details'}</strong></div><div className="progress-track"><i style={{ width: `${progress}%` }} /></div>
    {stage === 'details' && typeof installationMachine.extendedWarranty === 'boolean' && <p className="info-note" role="status">{installationMachine.extendedWarranty ? 'Extended warranty applies, as recorded by sales. Check the agreed coverage terms.' : 'Extended warranty does not apply, as recorded by sales.'}</p>}{stage !== 'verify' && linkedCustomer && <section className="installation-customer-summary"><span className="eyebrow">CUSTOMER LINKED TO THIS ORDER</span><h3>{linkedCustomer.name}</h3><p>{linkedCustomer.mobile}</p><p>{linkedCustomer.address}</p></section>}{stage === 'verify' ? <form className="form-stack compact" onSubmit={form.handleSubmit(verify)}>
      <p className="muted">Sign in with the mobile number and password provided by your administrator.</p>
      <label className="field-label">Engineer mobile<input {...form.register('mobile', { required: 'Enter your mobile number.' })} inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210" /></label>
      <label className="field-label">Password<input {...form.register('password', { required: 'Enter your password.' })} type="password" autoComplete="current-password" /></label>
      {error && <div className="alert-error">{error}</div>}
      <button className="button button-primary button-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in and continue'} <ArrowRight size={16} /></button>
    </form> : <form className="form-stack compact" onSubmit={prepareInstallationSubmit}>
      <p className="muted">A few details and your machine will be ready to go.</p>
      {(installationMachine.preInstallationChecklist?.length > 0 || installationMachine.packingList?.length > 0) && <details className="commissioning-disclosure installation-lists-disclosure">
        <summary><span>Pre-installation checklist and packing list</span><span className="installation-list-view">View full lists</span><span className="installation-list-hide">Hide lists</span></summary>
        <div className="installation-list-content"><InstallationLists resources={installationMachine} /></div>
      </details>}
      {Object.hasOwn(installationMachine, 'pendingBalance') && <p><b>Customer pending balance</b> {installationMachine.pendingBalance == null ? 'No payment records' : (installationMachine.pendingBalance / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' })}</p>}
      {typeof installationMachine.extendedWarranty !== 'boolean' && <>
      <label className="field-label">Extended warranty?<select required value={extendedWarranty} onChange={event => { setExtendedWarranty(event.target.value); setProofFile(null); }}><option value="">Select Yes or No</option><option value="yes">Yes</option><option value="no">No</option></select></label>
      {extendedWarranty !== 'no' && <small className="muted">Select Yes to upload proof of extended warranty.</small>}
      {extendedWarranty === 'yes' && <label className="field-label upload-label">
        <span><Camera size={17} /> Upload extended warranty proof <span className="optional">REQUIRED</span></span>
        <input required type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setProofFile(event.target.files?.[0] || null)} />
        <small>JPEG, PNG or WebP. Maximum 10 MB.</small>
      </label>}
      </>}
      <label className="field-label">Commissioning notes <span className="optional">OPTIONAL</span><textarea {...form.register('commissioningNotes')} rows="2" placeholder="Anything the support team should know?" /></label>
      <label className="field-label">Customer remarks<textarea rows={3} maxLength={2000} {...form.register('customerRemark')} /></label>
      {installationMachine.certificateRequired ? <details ref={certificateSection} className="commissioning-disclosure" onInvalidCapture={event => { event.currentTarget.open = true; }}>
        <summary>Installation and Commissioning Certificate</summary>
        <CommissioningCertificate form={form} machine={installationMachine} linkedCustomer={linkedCustomer} engineerName={installationMachine.installingEngineerName} signatures={signatures} setSignatures={setSignatures} setCertificateScan={setCertificateScan} />
      </details> : <>
      <div className="field-grid"><label className="field-label">Serial number<input readOnly={Boolean(installationMachine.serialNumber)} {...form.register('serialNumber', { required: 'Serial number is required.' })} /></label><label className="field-label">Installation date<input {...form.register('installationDate', { required: true })} type="date" /></label></div>
      <div className="field-grid"><label className="field-label">Product type<input readOnly={Boolean(installationMachine.productType)} {...form.register('productType', { required: 'Product type is required.' })} /></label><label className="field-label">Model<input readOnly={Boolean(installationMachine.model)} {...form.register('model')} /></label></div>
      <div className="field-grid"><label className="field-label">Invoice number<input readOnly={Boolean(installationMachine.invoiceNumber)} {...form.register('invoiceNumber', { maxLength: 100 })} /></label><label className="field-label">Invoice date<input type="date" readOnly={Boolean(installationMachine.invoiceDate)} {...form.register('invoiceDate')} /></label></div>
      <label className="field-label">Installation site address<textarea {...form.register('siteAddress', { required: 'Site address is required.' })} rows="2" placeholder="Street, city, state" /></label></>}
      <label className="field-label upload-label"><span><Camera size={17} /> Installation photo <span className="optional">REQUIRED</span></span><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required onChange={(event) => setInstallationPhoto(event.target.files?.[0] || null)} /> <small>Take a clear photo of the installed machine.</small></label>
      <label className="field-label upload-label"><span><FileText size={17} /> Invoice copy <span className="optional">OPTIONAL · PDF</span></span><input type="file" accept="application/pdf,.pdf" onChange={(event) => setInvoiceFile(event.target.files?.[0] || null)} /> <small>Upload a PDF invoice copy, up to 10 MB.</small></label>
      <div className="field-grid">{!installationMachine.certificateRequired && <label className="field-label">Customer name<input readOnly={Boolean(linkedCustomer)} {...form.register('customerName', { required: 'Customer name is required.' })} /></label>}<label className="field-label">Customer mobile<input readOnly={Boolean(linkedCustomer)} {...form.register('customerMobile', { required: 'Mobile is required.' })} inputMode="tel" /></label></div>
      <label className="field-label">Engineer remarks<textarea required {...form.register('engineerRemark', { validate: value => Boolean(value.trim()) || 'Enter installation remarks.', maxLength: { value: 2000, message: 'Keep the remark under 2000 characters.' } })} rows="3" maxLength="2000" placeholder="Add a note for the customer" /></label>
      {(!installationMachine.certificateRequired || form.watch('certificate.trainingGiven') !== 'no') && <div className="field-grid"><label className="field-label">Training given to — Name<input autoCapitalize="words" {...form.register('trainingRecipientName', { required: 'Training recipient name is required.' })} /></label><label className="field-label">Training recipient — Mobile<input {...form.register('trainingRecipientMobile', { required: 'Training recipient mobile is required.', pattern: { value: /^\+?[0-9\s-]{10,16}$/, message: 'Enter a valid mobile number.' } })} inputMode="tel" /></label></div>}
      <div className="field-grid"><label className="field-label">Owner name<input {...form.register('ownerName', { required: true })} /></label><label className="field-label">Owner number<input {...form.register('ownerMobile', { required: true, pattern: /^\+?[0-9\s-]{10,16}$/ })} inputMode="tel" /></label></div>
      <label className="customer-owner-manager-toggle"><input type="checkbox" {...form.register('managerSameAsOwner')} /> Manager is the same as owner</label>
      <div className="field-grid"><label className="field-label">Manager name<input readOnly={managerSameAsOwner} {...form.register('managerName', { required: true })} /></label><label className="field-label">Manager number<input readOnly={managerSameAsOwner} {...form.register('managerMobile', { required: true, pattern: /^\+?[0-9\s-]{10,16}$/ })} inputMode="tel" /></label></div>
      <div className="field-grid"><label className="field-label">Mechanic name<input {...form.register('mechanicName', { required: true })} /></label><label className="field-label">Mechanic number<input {...form.register('mechanicMobile', { required: true, pattern: /^\+?[0-9\s-]{10,16}$/ })} inputMode="tel" /></label></div>
      <div className="engineer-location-control"><button type="button" className="button button-outline button-sm" disabled={busy} onClick={captureInstallationLocation}><MapPin size={15} />{busy ? 'Capturing GPS…' : 'Update GPS location'}</button><small>{locationNotice || 'Use the saved customer location, or update it if required.'}</small></div>
      <div className="field-grid"><label className="field-label">Latitude<input {...form.register('latitude', { required: 'Capture or enter latitude.', valueAsNumber: true, min: -90, max: 90 })} type="number" step="any" /></label><label className="field-label">Longitude<input {...form.register('longitude', { required: 'Capture or enter longitude.', valueAsNumber: true, min: -180, max: 180 })} type="number" step="any" /></label></div>
      <div className="field-grid"><label className="field-label">State<input {...form.register('state', { required: 'State is required.' })} /></label><label className="field-label">District<input {...form.register('district', { required: 'District is required.' })} /></label></div>
      <div className="field-grid"><label className="field-label">City<input {...form.register('city', { required: 'City is required.' })} /></label><label className="field-label">PIN code<input {...form.register('pinCode', { required: 'PIN code is required.' })} /></label></div>
      {error && <div className="alert-error">{error}</div>}<button className="button button-primary button-full sticky-submit" disabled={busy}>{busy ? 'Saving installation…' : 'Complete installation'} <ArrowRight size={17} /></button>
    </form>}
  </div>;
}

function RegistrationFlow({ machine, installation, enrollmentToken, onRegistered }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useForm({ defaultValues: { name: installation?.customerName || '', mobile: installation?.customerMobile || '', serialNumber: installation?.serialNumber || machine.serialNumber || '', productType: machine.productType || '', model: machine.model || '', email: '', address: '', dealer: '', purchaseDate: '' } });
  async function submit(values) {
    setBusy(true); setError('');
    try {
      const data = await request('/customers/register', { method: 'POST', headers: { Authorization: `Bearer ${enrollmentToken}` }, body: JSON.stringify({ ...values, machineCode: machine.machineCode }) });
      localStorage.setItem(`machine:${machine.machineCode}`, data.customerToken);
      onRegistered(data.customer);
    } catch (exception) { setError(exception.message); } finally { setBusy(false); }
  }
  return <div className="flow-wrap"><div className="flow-heading"><span className="step-counter">CUSTOMER REGISTRATION</span><strong>Let's make it yours.</strong></div><p className="muted">Confirm your details so our team can give you the right support.</p>
    <form className="form-stack compact" onSubmit={form.handleSubmit(submit)}>
      <label className="field-label">Your name<input {...form.register('name', { required: 'Your name is required.' })} autoComplete="name" placeholder="Full name" /></label>
      <div className="field-grid"><label className="field-label">Mobile number<input {...form.register('mobile', { required: 'Mobile number is required.', pattern: { value: /^\+?[0-9\s-]{10,16}$/, message: 'Enter a valid mobile number.' } })} inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210" /></label><label className="field-label">Serial number<input {...form.register('serialNumber', { required: 'Serial number is required.' })} readOnly={Boolean(installation?.serialNumber)} /></label></div>
      <div className="field-grid"><label className="field-label">Email <span className="optional">OPTIONAL</span><input {...form.register('email')} type="email" autoComplete="email" placeholder="you@example.com" /></label><label className="field-label">Purchase date <span className="optional">OPTIONAL</span><input {...form.register('purchaseDate')} type="date" /></label></div>
      <label className="field-label">Address <span className="optional">OPTIONAL</span><textarea {...form.register('address')} rows="2" placeholder="Your address" /></label>
      {error && <div className="alert-error">{error}</div>}<button className="button button-primary button-full sticky-submit" disabled={busy}>{busy ? 'Registering…' : 'Register my machine'} <ArrowRight size={17} /></button>
      <small className="consent">Your phone has been verified for this installation.</small>
    </form>
  </div>;
}

function CustomerHome({ machine, customer, installation }) {
  const [mode, setMode] = useState('home');
  const [submissionKey] = useState(() => createRequestId());
  const [tickets, setTickets] = useState([]);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState(() => localStorage.getItem(`machine:${machine.machineCode}`));
  const goTickets = useCallback(async () => {
    try { const data = await request('/tickets/mine', { headers: { Authorization: `Bearer ${token}` } }); setTickets(data.items); setMode('tickets'); }
    catch (exception) { setError(exception.message); }
  }, [token]);
  async function submit(values) {
    setBusy(true); setError('');
    try {
      const key = submissionKey;
      const data = await request('/tickets', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': key }, body: JSON.stringify({ ...values, machineId: machine._id }) });
      setDone(data.ticket.ticketNumber);
    } catch (exception) { setError(exception.message); } finally { setBusy(false); }
  }
  if (!token) return <div className="flow-wrap"><div className="alert-error">Could not open this machine's customer session. Please scan its QR code again.</div></div>;
  if (done) return <Success title="We're on it" text="Your service request is with our team. Keep your reference handy." reference={done} action={<a className="button button-outline button-full" href={`/track/${done}`}>View service tracker <ArrowRight size={16} /></a>} />;
  if (mode === 'new-ticket') return <ServiceTicketForm machine={machine} onSubmit={submit} busy={busy} error={error} uploadToken={token} onBack={() => setMode('home')} />;
  if (mode === 'tickets') return <div className="flow-wrap"><button className="text-back" onClick={() => setMode('home')}>← Back to machine</button><div className="flow-heading"><span className="step-counter">SERVICE HISTORY</span><strong>Your requests</strong></div>{error && <div className="alert-error">{error}</div>}{tickets.length === 0 ? <div className="empty-state"><ClipboardList size={25} /><b>No service requests yet</b><span>You're all caught up.</span></div> : tickets.map((ticket) => <a key={ticket.ticketNumber} className="mini-ticket" href={`/track/${ticket.ticketNumber}`}><span><b>{ticket.issueCategory}</b><small>{ticket.ticketNumber} · {new Date(ticket.createdAt).toLocaleDateString('en-IN')}</small></span><StatusPill status={ticket.status} /></a>)}</div>;
  return <div className="flow-wrap"><span className="hello-label">GOOD TO HAVE YOU HERE</span><h2 className="customer-greeting">Hello{customer?.name ? `, ${customer.name.split(' ')[0]}` : ''}<span>!</span></h2><p className="muted">Your machine is registered and connected to our care team.</p><div className="machine-summary"><div className="machine-summary-icon"><Wrench size={19} /></div><span><small>Product no.: {machine.serialNumber || 'Not recorded'}</small><b>{machine.productType || 'Registered machine'}</b><small>Model: {machine.model || 'Not recorded'}</small></span><BadgeCheck size={18} className="green-icon" /></div><ProductInvoiceDetails machine={machine} /><ResourceLinks id={machine._id} token={token} customer />{installation?.serviceReport?.engineerRemark && <div className="customer-engineer-remark"><b>Engineer's remark</b><p>{installation.serviceReport.engineerRemark}</p></div>}<button className="button button-primary button-full" onClick={() => setMode('new-ticket')}><Plus size={17} /> Raise a service request</button><button className="button button-soft button-full" onClick={goTickets}><ClipboardList size={17} /> View my service requests <ArrowRight size={16} className="button-end" /></button><div className="support-strip"><CircleHelp size={16} /><span>{brand.supportPhone ? <>Need urgent help? Call <a href={`tel:${brand.supportPhone.replace(/\s/g, '')}`}>{brand.supportPhone}</a></> : 'For urgent help, contact your machine supplier.'}</span></div></div>;
}


function TicketTracker() {
  const { ticketNumber } = useParams();
  const [tickets, setTickets] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const tokens = [...new Set([sessionStorage.getItem('company-customer-token'), ...Object.keys(sessionStorage).filter(k => k.startsWith('qr-customer:')).map(k => sessionStorage.getItem(k)), ...Object.keys(localStorage).filter(k => k.startsWith('machine:')).map(k => localStorage.getItem(k))].filter(Boolean))];
    const load = async () => {
      try { const ticket = await loadTrackedTicket(request, tokens, ticketNumber); if (active) { setTickets([ticket]); setError(''); } }
      catch (e) { if (active) { setTickets([]); setError(e.message); } }
      finally { if (active) setLoading(false); }
    };
    setTickets([]); setLoading(true); load();
    const timer = setInterval(load, 15000); window.addEventListener('focus', load);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', load); };
  }, [ticketNumber]);
  const ticket = tickets.find((item) => item.ticketNumber === ticketNumber);
  const steps = ['Open', 'Assigned', 'In Progress', 'Resolved', 'Closed'];
  const active = ticket ? Math.max(0, steps.indexOf(ticket.status)) : 0;
  return <PublicShell label="SERVICE TRACKER"><div className="public-card tracker-card"><span className="eyebrow">YOUR SERVICE REQUEST</span><h2>We're on it.</h2><p className="muted">Ticket <b>{ticketNumber}</b></p>{loading && <p role="status">Loading ticket status...</p>}{error && <div className="alert-error">{error}<p><Link to="/start">Verify phone and view service requests</Link></p></div>}{ticket && <>{ticket.assignedEngineer?.name && <p className="info-note">Assigned engineer: <b>{ticket.assignedEngineer.name}</b></p>}<div className="timeline">{steps.map((step, index) => <div className={`timeline-step ${index <= active ? 'complete' : ''} ${step === ticket.status ? 'current' : ''}`} key={step}><span className="timeline-dot">{index < active ? <Check size={13} /> : index + 1}</span><span><b>{step}</b><small>{ticket.statusHistory?.find((item) => item.status === step)?.at ? new Date(ticket.statusHistory.find((item) => item.status === step).at).toLocaleString('en-IN') : index === 0 ? new Date(ticket.createdAt).toLocaleString('en-IN') : 'We’ll update this as your request progresses'}</small></span></div>)}</div><div className="tracker-issue"><small>ISSUE REPORTED</small><b>{ticket.issueCategory}</b><p>{ticketProductText(ticket, 'productName')} · Product no.: {ticketProductText(ticket, 'productNumber')} · Model: {ticketProductText(ticket, 'model')}</p><p>{ticket.description}</p></div></>}</div></PublicShell>;
}

const navGroups = [
  { label: 'MAIN DASHBOARD', links: [{ to: '/admin', title: 'Main dashboard', icon: Gauge, end: true }, { to: '/admin/customers', title: 'Customers', icon: Users }, { to: '/admin/masters', title: 'Masters', icon: ClipboardList }, { to: '/admin/sales', title: 'Sales', icon: FileSpreadsheet }, { to: '/admin/service', title: 'Service', icon: LifeBuoy }, { to: '/admin/installation', title: 'Installation', icon: Wrench }, { to: '/admin/expenses', title: 'Expense approvals', icon: FileText }] },
  { label: 'SERVICE MANAGEMENT', serviceOnly: true, links: [{ to: '/admin/service/tickets', title: 'Service tickets', icon: LifeBuoy }, { to: '/admin/service/machines', title: 'Machines', icon: Factory }] },
  { label: 'SERVICE TOOLS', serviceOnly: true, adminOnly: true, links: [{ to: '/admin/service/qr-codes', title: 'Company QR', icon: QrCode }] },
  { label: 'MANAGEMENT', adminOnly: true, links: [{ to: '/admin/attendance', title: 'Employee attendance', icon: Camera }, { to: '/admin/service/team', title: 'Team members', icon: ShieldCheck }] }
];

function AdminApp() {
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('nexus-user')); } catch { return null; } });
  const [mobileNav, setMobileNav] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem('nexus-dark') === 'true');
  const { pathname } = useLocation();
  const inService = pathname.startsWith('/admin/service');
  const navigate = useNavigate();
  useEffect(() => { document.body.classList.toggle('dark-mode', dark); localStorage.setItem('nexus-dark', String(dark)); }, [dark]);
  useEffect(() => {
    if (!localStorage.getItem('nexus-token')) navigate('/login', { replace: true });
    else if (!user) { try { setUser(JSON.parse(localStorage.getItem('nexus-user'))); } catch { navigate('/login', { replace: true }); } }
  }, [navigate, user]);
  function logout() { localStorage.removeItem('nexus-token'); localStorage.removeItem('nexus-user'); navigate('/login'); }
  if (!user) return <PageLoader />;
  if (user.role === 'sales') return <Navigate to="/sales/login" replace />;
  return <div className="admin-layout">
    {mobileNav && <button aria-label="Close navigation" className="nav-scrim" onClick={() => setMobileNav(false)} />}
    <aside id="workspace-navigation" aria-label="Workspace navigation" role={mobileNav ? 'dialog' : undefined} aria-modal={mobileNav || undefined} className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}><div className="sidebar-brand"><Brand /><button type="button" className="icon-button mobile-drawer-close" aria-label="Close navigation" onClick={() => setMobileNav(false)}><X size={20}/></button></div><div className="workspace-select"><span className="workspace-avatar">{brand.name[0]}</span><span><b>{brand.name}</b><small>Service operations</small></span><ChevronDown size={15} /></div>
      <nav>{navGroups.map((group) => group.serviceOnly && !inService || group.adminOnly && user.role !== 'admin' ? null : <div className="nav-group" key={group.label}><span className="nav-label">{group.label}</span>{group.links.filter(({ to }) => (user.role !== 'sales' || to === '/admin/sales') && (user.role === 'admin' || !['/admin/expenses', '/admin/masters'].includes(to))).map(({ to, title, icon: Icon, end }) => <Fragment key={to}><NavLink key={to} to={to} end={end} onClick={() => setMobileNav(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={17} strokeWidth={1.8} /><span>{title}</span></NavLink>{to === '/admin' && <HrSidebar role={user.role} onNavigate={() => setMobileNav(false)} />}</Fragment>)}</div>)}
      </nav>
      <div className="sidebar-bottom"><div className="help-card"><span className="help-icon"><CircleHelp size={16} /></span><b>Need a hand?</b><small>We’re happy to help.</small>{brand.supportEmail && <a href={`mailto:${brand.supportEmail}`}>Contact support <ArrowRight size={13} /></a>}</div><button className="profile-button" onClick={logout}><span className="profile-avatar">{user.name?.[0] || 'A'}</span><span><b>{user.name}</b><small>{user.role?.charAt(0).toUpperCase() + user.role?.slice(1)} account</small></span><LogOut size={16} /></button></div>
    </aside>
    <div className="admin-main"><header className="topbar"><div className="topbar-left"><button className="icon-button nav-toggle" onClick={() => setMobileNav(true)} aria-label="Open navigation" aria-expanded={mobileNav} aria-controls="workspace-navigation"><Menu size={20} /></button><span className="admin-mobile-logo"><BrandLogo /></span><span className="breadcrumb">Workspace <span>/</span> <b><CurrentSection /></b></span></div><div className="topbar-actions"><span className="topbar-date">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span><button className="icon-button theme-toggle" aria-label="Toggle dark mode" onClick={() => setDark(!dark)}><Moon size={18} /></button>{user.role === 'admin' && <AdminClaimNotifications token={localStorage.getItem('nexus-token')} />}<span className="topbar-divider" /><button className="top-profile" onClick={logout}><span className="profile-avatar small">{user.name?.[0] || 'A'}</span><ChevronDown size={14} /></button></div></header>
      <div className="admin-content">
        {(pathname === '/hr' || pathname.startsWith('/hr/')) ? <HrRoutes role={user.role} /> : <Routes>
        <Route index element={user.role === 'sales' ? <Navigate to="/admin/sales" replace /> : <MainDashboard user={user} />} />
        <Route path="sales/*" element={user.role === 'admin' ? <SalesWorkspace user={user} /> : <Navigate to="/admin/service" replace />} />
        <Route path="masters/*" element={user.role === 'admin' ? <Masters /> : <Navigate to="/admin" replace />} />
        <Route path="categories" element={<Navigate to="/admin/masters/customer-categories" replace />} />
        <Route path="installation" element={<InstallationModule user={user} />} />
        {user.role === 'admin' && <Route path="installation/requests" element={<InstallationRequestsAdmin />} />}
        <Route path="expenses" element={user.role === 'admin' ? <FinanceWorkspace token={localStorage.getItem('nexus-token')} admin /> : <Navigate to="/admin/service" replace />} />
        <Route path="access-control" element={<Navigate to={user.role === 'admin' ? '/admin/sales/settings' : '/admin/service'} replace />} />
        <Route path="attendance" element={user.role === 'admin' ? <AdminAttendance /> : <Navigate to="/admin/service" replace />} />
        <Route path="service" element={<Overview user={user} />} />
        <Route path="service/visits" element={<CustomerVisitReport />} />
        <Route path="service/reports" element={<ServiceReports />} />
        <Route path="service/tickets" element={<DataPage type="tickets" title="Service tickets" description="Review, assign and track customer requests." canDelete={user.role === 'admin'} />} />
        <Route path="service/machines" element={<DataPage type="machines" title="Machines" description="Every machine in your connected fleet." canDelete={user.role === 'admin'} />} />
        <Route path="installation/records" element={<DataPage type="installations" title="Installation records" description="Field installation records from your team." canDownloadCommissioning={user.role === 'admin'} />} />
        <Route path="service/installations" element={<Navigate to="/admin/installation/records" replace />} />
        <Route path="service/customers" element={<Navigate to="/admin/customers" replace />} />
        <Route path="service/qr-codes" element={user.role === 'admin' ? <CompanyQr /> : <Navigate to="/admin/service" replace />} />
        <Route path="service/team" element={user.role === 'admin' ? <TeamPage /> : <Navigate to="/admin/service" replace />} />
        <Route path="tickets" element={<Navigate to="/admin/service/tickets" replace />} />
        <Route path="machines" element={<Navigate to="/admin/service/machines" replace />} />
        <Route path="installations" element={<Navigate to="/admin/installation/records" replace />} />
        <Route path="customers" element={<CustomersPage user={user} />} />
        <Route path="customer-qr" element={<Navigate to="/admin/service/qr-codes" replace />} />
        <Route path="sales/customers" element={<Navigate to="/admin/customers" replace />} />
        <Route path="qr-codes" element={<Navigate to="/admin/service/qr-codes" replace />} />
        <Route path="team" element={<Navigate to="/admin/service/team" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>}</div>
      <MobileAdminNav role={user.role} drawerOpen={mobileNav} onOpen={() => setMobileNav(true)} onClose={() => setMobileNav(false)} />
      <footer className="admin-footer"><span>© 2026 {brand.name}</span></footer>
    </div>
  </div>;
}

function CurrentSection() {
  const { pathname } = useLocationShim();
  if (pathname === '/admin') return 'Main Dashboard';
  if (pathname === '/admin/service') return 'Service Overview';
  if (pathname.startsWith('/admin/service/')) return `Service / ${pathname.split('/').filter(Boolean).at(-1).replace('-', ' ').replace(/^\w/, (letter) => letter.toUpperCase())}`;
  return pathname.split('/').filter(Boolean).at(-1)?.replace('-', ' ').replace(/^\w/, (letter) => letter.toUpperCase()) || 'Overview';
}
function useLocationShim() { return { pathname: window.location.pathname }; }

function dateInputValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function ReportingPeriod({ from, to }) {
  const display = (value) => new Date(`${value}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return <small className="reporting-period">Selected period: {display(from)} – {display(to)}</small>;
}

function dashboardRange(preset) {
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  if (preset === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (preset === 'month') start.setDate(1);
  if (preset === 'year') start.setMonth(0, 1);
  return { from: dateInputValue(start), to: dateInputValue(end) };
}

function DateRangeFilter({ preset, from, to, onPresetChange, onRangeChange }) {
  const [customFrom, setCustomFrom] = useState(from);
  const [customTo, setCustomTo] = useState(to);
  useEffect(() => { setCustomFrom(from); setCustomTo(to); }, [from, to]);
  function choosePreset(value) {
    onPresetChange(value);
    if (value !== 'custom') onRangeChange(dashboardRange(value));
  }
  function applyCustomRange(event) {
    event.preventDefault();
    if (customFrom && customTo && customFrom <= customTo) onRangeChange({ from: customFrom, to: customTo });
  }
  return <div className="dashboard-filters">
    <label className="dashboard-filter-select"><span className="sr-only">Date range</span><select value={preset} onChange={(event) => choosePreset(event.target.value)}><option value="today">Today</option><option value="week">This Week</option><option value="month">This Month</option><option value="year">This Year</option><option value="custom">Custom Range</option></select></label>
    {preset === 'custom' && <form className="custom-date-range" onSubmit={applyCustomRange}>
      <label><span className="sr-only">From date</span><input aria-label="From date" type="date" value={customFrom} max={customTo || undefined} onChange={(event) => setCustomFrom(event.target.value)} required /></label>
      <label><span className="sr-only">To date</span><input aria-label="To date" type="date" value={customTo} min={customFrom || undefined} onChange={(event) => setCustomTo(event.target.value)} required /></label>
      <button className="button button-outline button-sm" disabled={!customFrom || !customTo || customFrom > customTo}>Apply</button>
    </form>}
  </div>;
}

function useManagementAnalytics(from, to) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    request(`/management-dashboard?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, { signal: controller.signal })
      .then(setData)
      .catch((exception) => { if (!controller.signal.aborted) setError(exception.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [from, to]);
  return { data, error, loading };
}

function DashboardPageHeading({ eyebrow, title, description, children }) {
  return <div className="management-page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}

function AnalyticsStat({ label, value, detail, icon: Icon, tint = 'mint' }) {
  return <article className="metric-card management-stat"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tint}`}><Icon size={18} /></span></div><strong className="metric-number">{value}</strong><div className="metric-foot"><span>{detail}</span></div></article>;
}

function DashboardTrendChart({ items }) {
  const max = Math.max(1, ...items.flatMap((item) => [item.tickets, item.installations]));
  const hasActivity = items.some((item) => item.tickets || item.installations);
  const formatPeriod = (period) => {
    const date = new Date(`${period.length === 7 ? `${period}-01` : period}T12:00:00+05:30`);
    return date.toLocaleDateString('en-IN', period.length === 7
      ? { month: 'short', year: '2-digit', timeZone: 'Asia/Kolkata' }
      : { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  };
  return <section className="panel management-chart-panel">
    <div className="panel-heading"><div><span className="eyebrow">RECORDED ACTIVITY</span><h2>Service and installations</h2></div><div className="trend-legend"><span><i className="trend-service" />Service tickets</span><span><i className="trend-installation" />Installations</span></div></div>
    {hasActivity ? <div className="management-trend-chart">{items.map((item) => <div className="management-trend-column" key={item.period} title={`${item.period}: ${item.tickets} tickets, ${item.installations} installations`}>
      <div className="management-trend-bars"><i className="trend-service" style={{ height: `${item.tickets ? Math.max(4, item.tickets / max * 100) : 0}%` }} /><i className="trend-installation" style={{ height: `${item.installations ? Math.max(4, item.installations / max * 100) : 0}%` }} /></div>
      <span>{formatPeriod(item.period)}</span>
    </div>)}</div> : <div className="dashboard-empty"><Activity size={21} /><b>No activity in this date range</b><span>Service and installation records will appear here when available.</span></div>}
  </section>;
}

function MainDashboard({ user }) {
  const [preset,setPreset]=useState('month');
  const [range,setRange]=useState(()=>dashboardRange('month'));
  return <BusinessDashboard user={user} range={range} filter={<DateRangeFilter preset={preset} from={range.from} to={range.to} onPresetChange={setPreset} onRangeChange={setRange}/>}/>;
}

function InstallationModule({ user }) {
  const [preset, setPreset] = useState('month');
  const [range, setRange] = useState(() => dashboardRange('month'));
  const { data, error, loading } = useManagementAnalytics(range.from, range.to);
  return <div className="management-dashboard">
    <DashboardPageHeading eyebrow="INSTALLATION" title="Installation overview" description="Completed installs and machines awaiting installation.">
      <DateRangeFilter preset={preset} from={range.from} to={range.to} onPresetChange={setPreset} onRangeChange={setRange} />
    </DashboardPageHeading>
    {error && <div className="alert-error" role="alert">{error}</div>}
    {user.role === 'admin' && <Link className="button button-outline button-sm" to="/admin/installation/requests">View installation requests <ArrowRight size={14} /></Link>}
    <div className="management-summary-grid installation-summary">
      <AnalyticsStat label="Completed installations" value={loading ? '—' : data?.installation.completed ?? '—'} detail="Installation date in selected period" icon={Check} tint="green" />
      <AnalyticsStat label="Pending installation" value={loading ? '—' : data?.installation.pending ?? '—'} detail="Generated machines created in selected period" icon={Wrench} tint="amber" />
      <AnalyticsStat label="Machines created" value={loading ? '—' : data?.installation.machinesCreated ?? '—'} detail="Created in selected period" icon={Factory} tint="blue" />
      <AnalyticsStat label="Installation progress" value={loading ? '—' : data?.installation.progress == null ? '—' : `${data.installation.progress}%`} detail="Completed vs. machines created in period" icon={Activity} tint="purple" />
    </div>
    {data && <DashboardTrendChart items={data.trend} />}
    <section className="panel installation-record-panel">
      <div className="panel-heading"><div><span className="eyebrow">RECORDED IN SELECTED PERIOD</span><h2>Completed installations</h2></div><Link to="/admin/installation/records" className="panel-link">View all installation records <ArrowRight size={14} /></Link></div>
      {loading ? <PageLoader /> : data?.installation.recent.length ? <div className="table-scroll"><table><thead><tr><th>MACHINE</th><th>CUSTOMER</th><th>ENGINEER</th><th>DATE</th><th>SITE ADDRESS</th></tr></thead><tbody>{data.installation.recent.map((item) => <tr key={item.id}><td><b>{item.machineCode}</b></td><td>{item.customerName}</td><td>{item.engineerName}</td><td>{new Date(item.installationDate).toLocaleDateString('en-IN')}</td><td>{item.siteAddress}</td></tr>)}</tbody></table></div> : <div className="dashboard-empty"><Wrench size={21} /><b>No installations in this date range</b><span>Try a different date filter or view all installation records.</span></div>}
    </section>
  </div>;
}

function Overview({ user }) { return <ServiceDashboard user={user}/>; }

function ExportButton({ type, search = '', status = '', compact = false, installationId, filters = {}, selectedIds = null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function exportData() {
    setBusy(true); setError('');
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (installationId) params.set('installationId', installationId);
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    if (selectedIds?.length) params.set('ids', selectedIds.join(','));
    const query = params.size ? `?${params}` : '';
    try { await downloadFile(`/export/${type}${query}`, `${type}.xlsx`, { timeoutMs: 300000 }); }
    catch (exception) { setError(exception.message); }
    finally { setBusy(false); }
  }
  return <span className={compact ? 'export-control compact' : 'export-control'}>
    <button type="button" className="button button-outline" onClick={exportData} disabled={busy || Boolean(selectedIds && !selectedIds.length)}>
      <Download size={16} /> {busy ? 'Preparing…' : installationId ? 'Download report' : selectedIds ? `Export selected (${selectedIds.length})` : type === 'installations' ? 'Export All to Excel' : 'Export to Excel'}
    </button>
    {error && <small className="field-error">{error}</small>}
  </span>;
}

function DataPage({ type, title, description, canDelete = false, canDownloadCommissioning = false }) {
  const [data, setData] = useState({ items: [], total: 0, page: 1 });
  const pageLocation = useLocation();
  const requestedSearch = new URLSearchParams(pageLocation.search).get('search') || '';
  const [search, setSearch] = useState(requestedSearch);
  useEffect(()=>{setSearch(requestedSearch);setPage(1);},[requestedSearch]);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [deletingId, setDeletingId] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [whatsappNotification, setWhatsappNotification] = useState(null);
  const [selected, setSelected] = useState(null);
  const [ticketDetail, setTicketDetail] = useState(null);
  const [installationReport, setInstallationReport] = useState(null);
  const [reportFilters, setReportFilters] = useState({from:'',to:'',customer:'',engineer:'',product:'',status:''});
  const [selectedReports, setSelectedReports] = useState([]);
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketError, setTicketError] = useState('');
  const [assignmentOptions, setAssignmentOptions] = useState({ serviceUsers: [], engineers: [] });
  const [assignment, setAssignment] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const load = useCallback(() => {
    setBusy(true); setError('');
    const params = new URLSearchParams({ page, limit: 10 });
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (type === 'installations') for (const [key,value] of Object.entries(reportFilters)) if (value) params.set(key,value);
    request(`/${type}?${params}`).then(setData).catch((exception) => setError(exception.message)).finally(() => setBusy(false));
  }, [type, page, search, status, reportFilters]);
  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [load]);
  useEffect(() => {
    if (type === 'tickets') request('/assignment-options').then(setAssignmentOptions).catch((exception) => setError(exception.message));
  }, [type]);
  const exportType = type === 'machines' ? 'machine-master' : type;
  const columns = type === 'tickets' ? ['Ticket', 'Customer', 'Date', 'Time (IST)', 'Product', 'Product / serial no.', 'Model', 'Machine QR no.', 'Nature of issue', 'Priority', 'Status', 'Assigned to'] : type === 'machines' ? ['Machine code', 'Product', 'Model', 'Serial number', 'Status', 'Created'] : type === 'customers' ? ['Customer', 'Mobile', 'Email', 'Machine', 'Registered'] : type === 'installations' ? ['Machine', 'Serial number', 'Customer', 'Engineer', 'Installation date', 'Invoice copy', "Engineer's remark", 'Report'] : ['Machine', 'Serial number', 'Customer', 'Engineer', 'Installation date'];
  function rowCells(row) {
    if (type === 'tickets') return [<b className="ticket-id">{row.ticketNumber}</b>, row.customer?.name, ticketDate(row.createdAt), ticketTime(row.createdAt), ticketProductText(row, 'productName'), ticketProductText(row, 'productNumber'), ticketProductText(row, 'model'), row.machine?.machineCode, <span>{row.issueCategory}<small style={{ display: 'block', maxWidth: 240, whiteSpace: 'normal', marginTop: 5 }}>{row.description}</small></span>, <span className={`priority priority-${row.priority?.toLowerCase()}`}><i />{row.priority}</span>, <StatusPill status={row.status} />, row.assignedEngineer?.name || row.assignedTo?.name || 'Unassigned'];
    if (type === 'machines') return [<b>{row.machineCode}</b>, row.productType || '—', row.model || '—', row.serialNumber || '—', <StatusPill status={row.status} />, new Date(row.createdAt).toLocaleDateString('en-IN')];
    if (type === 'customers') return [<b>{row.name}</b>, row.mobile, row.email || '—', row.machine?.machineCode, new Date(row.createdAt).toLocaleDateString('en-IN')];
    if (type === 'installations') return [row.machine?.machineCode, row.serialNumber, row.customerName, row.engineerName || '—', new Date(row.installationDate).toLocaleDateString('en-IN'), row.serviceReport?.invoiceCopy?.url ? <a href={row.serviceReport.invoiceCopy.url} target="_blank" rel="noreferrer">View PDF</a> : '—', row.serviceReport?.engineerRemark || '—', row.serviceReport ? <button type="button" className="button button-outline button-sm" onClick={()=>setInstallationReport(row)}>View report</button> : 'Not recorded'];
    return [row.machine?.machineCode, row.serialNumber, row.customerName, row.engineerName || '—', new Date(row.installationDate).toLocaleDateString('en-IN')];
  }
  async function openTicket(row) {
    setSelected(row);
    setTicketDetail(null);
    setTicketError('');
    setTicketBusy(true);
    try {
      const detail = await request(`/tickets/${row._id}`);
      setTicketDetail(detail);
      setAssignment(detail.ticket.assignedEngineer?._id
        ? `engineer:${detail.ticket.assignedEngineer._id}`
        : detail.ticket.assignedTo?._id ? `service:${detail.ticket.assignedTo._id}` : '');
      setResolutionNotes(detail.ticket.resolutionNotes || '');
      setInternalNote('');
    } catch (exception) { setTicketError(exception.message); }
    finally { setTicketBusy(false); }
  }
  async function updateTicket() {
    if (!ticketDetail) return;
    try {
      const payload = {
        status: ticketDetail.ticket.status,
        assignedTo: assignment.startsWith('service:') ? assignment.slice('service:'.length) : null,
        assignedEngineer: assignment.startsWith('engineer:') ? assignment.slice('engineer:'.length) : null,
        internalNote,
        resolutionNotes
      };
      const result = await request(`/tickets/${selected._id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      setSelected(null); setTicketDetail(null);
      setWhatsappNotification(result.engineerNotification?.whatsappUrl
        ? { url: result.engineerNotification.whatsappUrl, engineerName: result.ticket.assignedEngineer?.name || 'engineer' }
        : null);
      setToast(result.engineerNotification && !result.engineerNotification.sent
        ? `Ticket updated. ${result.engineerNotification.message}`
        : result.engineerNotification?.sent ? 'Ticket updated and engineer notified.' : 'Ticket updated.');
      load(); setTimeout(() => setToast(''), 6000);
    } catch (exception) { setError(exception.message); }
  }
  async function deleteRecord(row) {
    const label = type === 'tickets' ? `service ticket ${row.ticketNumber}` : type === 'machines' ? `machine ${row.machineCode}` : `customer ${row.name}`;
    const relatedRecordsWarning = type === 'machines'
      ? ' This also permanently deletes its installation, customer record, and service tickets.'
      : type === 'customers'
        ? ' This also permanently deletes the customer’s service tickets and returns their machine to installed status.'
        : '';
    if (!window.confirm(`Delete ${label}?${relatedRecordsWarning} This cannot be undone.`)) return;
    setDeletingId(row._id);
    setError('');
    try {
      await request(`/${type}/${row._id}`, { method: 'DELETE' });
      if (selected?._id === row._id) {
        setSelected(null);
        setTicketDetail(null);
      }
      setToast(`${type === 'tickets' ? 'Service ticket' : type === 'machines' ? 'Machine' : 'Customer'} deleted.`);
      if (data.items.length === 1 && page > 1) setPage(page - 1);
      else load();
      setTimeout(() => setToast(''), 6000);
    } catch (exception) { setError(exception.message); }
    finally { setDeletingId(''); }
  }
  const statuses = type === 'tickets' ? ['', 'Open', 'Assigned', 'In Progress', 'Resolved', 'Closed'] : type === 'machines' ? ['', 'generated', 'installed', 'registered'] : [];
  const hasDeleteActions = canDelete && ['tickets', 'machines', 'customers'].includes(type);
  return <div className="data-page"><div className="page-heading"><div><span className="eyebrow">OPERATIONS</span><h1>{title}</h1><p>{description}</p></div><div className="sales-actions">{type === 'installations' && <ExportButton type={exportType} search={search} filters={reportFilters} selectedIds={selectedReports} />}<ExportButton type={exportType} search={search} status={status} filters={type === 'installations' ? reportFilters : {}} /></div></div>
    <section className="panel data-panel"><div className="data-toolbar"><div className="search-box"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); setSelectedReports([]); }} placeholder={`Search ${type}…`} /></div><div className="toolbar-actions">{statuses.length > 0 && <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{statuses.filter(Boolean).map((value) => <option key={value} value={value}>{value}</option>)}</select>}<span className="result-count">{data.total} records</span></div></div>
      {type === 'installations' && <div className="sales-actions" style={{margin:'12px 0',flexWrap:'wrap'}}>{[['from','From','date'],['to','To','date'],['customer','Customer','text'],['engineer','Engineer','text'],['product','Product','text']].map(([key,label,inputType])=><label className="field-label" key={key}>{label}<input type={inputType} value={reportFilters[key]} onChange={event=>{setPage(1);setSelectedReports([]);setReportFilters(current=>({...current,[key]:event.target.value}));}} /></label>)}<label className="field-label">Status<select value={reportFilters.status} onChange={event=>{setPage(1);setSelectedReports([]);setReportFilters(current=>({...current,status:event.target.value}));}}><option value="">All statuses</option><option value="installed">Installed</option><option value="registered">Registered</option></select></label></div>}
      {error && <div className="alert-error table-alert">{error}</div>}
      <div className="table-scroll"><table><thead><tr>{type === 'installations' && <th><input type="checkbox" aria-label="Select all installations on this page" checked={data.items.length > 0 && data.items.every(row=>selectedReports.includes(row._id))} onChange={event=>setSelectedReports(current=>event.target.checked?[...new Set([...current,...data.items.map(row=>row._id)])]:current.filter(id=>!data.items.some(row=>row._id===id)))}/></th>}{columns.map((column) => <th key={column}>{column}</th>)}{type === 'tickets' && <th />}{hasDeleteActions && <th>ACTIONS</th>}</tr></thead><tbody>{busy ? Array.from({ length: 5 }, (_, i) => <tr key={i}><td colSpan={columns.length + Number(type === 'tickets') + Number(hasDeleteActions)}><span className="skeleton skeleton-row" /></td></tr>) : data.items.length ? data.items.map((row) => <tr key={row._id} className={type === 'tickets' ? 'clickable-row' : ''} onClick={() => type === 'tickets' && openTicket(row)}>{type === 'installations' && <td><input type="checkbox" aria-label={'Select installation for '+row.customerName} checked={selectedReports.includes(row._id)} onChange={event=>setSelectedReports(current=>event.target.checked?[...current,row._id]:current.filter(id=>id!==row._id))}/></td>}{rowCells(row).map((cell, i) => <td key={i}>{cell}</td>)}{type === 'tickets' && <td><ArrowUpRight size={15} className="table-action-icon" /></td>}{hasDeleteActions && <td><button type="button" className="button button-sm button-danger" disabled={Boolean(deletingId)} onClick={(event) => { event.stopPropagation(); deleteRecord(row); }} aria-label={`Delete ${type === 'tickets' ? row.ticketNumber : type === 'machines' ? row.machineCode : row.name}`}><Trash2 size={14} /> {deletingId === row._id ? 'Deleting…' : 'Delete'}</button></td>}</tr>) : <tr><td colSpan={columns.length + Number(type === 'tickets') + Number(hasDeleteActions)}><div className="empty-state table-empty"><ClipboardList size={23} /><b>Nothing to show just yet</b><span>Try adjusting your filters or search.</span></div></td></tr>}</tbody></table></div>
      <div className="pagination"><span>Showing {data.total ? (page - 1) * 10 + 1 : 0}–{Math.min(page * 10, data.total)} of {data.total}</span><div><button className="button button-outline button-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span className="page-number">{page}</span><button className="button button-outline button-sm" disabled={page * 10 >= data.total} onClick={() => setPage(page + 1)}>Next</button></div></div>
    </section>{toast && <div className="toast"><Check size={16} /><span>{toast}</span>{whatsappNotification && <a className="toast-action" href={whatsappNotification.url} target="_blank" rel="noreferrer">Send to {whatsappNotification.engineerName} on WhatsApp</a>}</div>}
    <Dialog open={!!installationReport} onClose={()=>setInstallationReport(null)} fullWidth maxWidth="sm"><DialogTitle>Installation report</DialogTitle><DialogContent><b>{installationReport?.customerName}</b><p>{installationReport?.engineerName} | {installationReport?.serialNumber}</p><ServiceReportDetails report={installationReport?.serviceReport}/>{canDownloadCommissioning && installationReport && <ExportButton type="installations" installationId={installationReport._id} compact />}{installationReport?.hasCommissioningCertificate && <SavedCommissioningCertificate key={installationReport._id} installationId={installationReport._id} />}{installationReport?.extendedWarranty && installationReport?.extendedWarrantySource !== 'sales' && localStorage.getItem('nexus-token') && <button className="button button-outline button-sm" type="button" onClick={() => downloadFile('/product-resources/installation-proof/' + installationReport._id, 'extended-warranty-proof').catch(error => setError(error.message))}>Download warranty proof</button>}</DialogContent><DialogActions><MuiButton onClick={()=>setInstallationReport(null)}>Close</MuiButton></DialogActions></Dialog>
    {selected && <div className="ticket-detail" onClick={() => { setSelected(null); setTicketDetail(null); }}><section className="ticket-detail-card" onClick={(event) => event.stopPropagation()}><div className="ticket-detail-head"><div><span className="eyebrow">TICKET DETAILS</span><h2>{selected.ticketNumber}</h2></div><button className="icon-button" onClick={() => { setSelected(null); setTicketDetail(null); }} aria-label="Close"><X size={19} /></button></div>
      {ticketError && <div className="alert-error">{ticketError}</div>}
      {ticketBusy && <PageLoader />}
      {ticketDetail && <>
        <div className="ticket-detail-summary"><span><small>CUSTOMER</small><b>{ticketDetail.ticket.customer?.name}</b><small>{ticketDetail.ticket.customer?.mobile}</small></span><span><small>MACHINE</small><b>{ticketDetail.machineHistory.machine.machineCode}</b><small>{ticketDetail.machineHistory.machine.productType} · {ticketDetail.machineHistory.machine.model || '—'}</small></span><span><small>PRODUCT / SERIAL NO.</small><b>{ticketProductText(ticketDetail.ticket, 'productNumber')}</b><small>Model: {ticketProductText(ticketDetail.ticket, 'model')}</small></span><span><small>REPORTED (IST)</small><b>{ticketDate(ticketDetail.ticket.createdAt)}</b><small>{ticketTime(ticketDetail.ticket.createdAt)}</small></span><span><small>NATURE OF ISSUE</small><b>{ticketDetail.ticket.issueCategory}</b><small>{ticketDetail.ticket.priority} priority</small></span></div>
        {ticketDetail.ticket.operatorName && <p><b>Operator / Technician</b> {ticketDetail.ticket.operatorName} · {ticketDetail.ticket.operatorMobile}</p>}
        {ticketDetail.ticket.serviceAddress && <p><b>Service address</b> {ticketDetail.ticket.serviceAddress}</p>}
        <ServiceReportDetails report={ticketDetail.ticket.serviceReport} />
        <div className="ticket-description"><span className="eyebrow">CUSTOMER DESCRIPTION</span><p>{ticketDetail.ticket.description}</p>{ticketDetail.ticket.errorCode && <small>Error code: {ticketDetail.ticket.errorCode}</small>}</div>
        {ticketDetail.ticket.hasComplaintVideo && <button type="button" className="button button-outline button-sm" onClick={() => downloadFile('/tickets/' + ticketDetail.ticket._id + '/video', 'service-complaint').catch(error => setError(error.message))}>Download complaint video</button>}
        {ticketDetail.ticket.photos?.length > 0 && <div className="ticket-photos">{ticketDetail.ticket.photos.map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.url}><img src={photo.url} alt="Customer-submitted issue" loading="lazy" /></a>)}</div>}
        <div className="detail-edit-grid"><label className="field-label">Status<select value={ticketDetail.ticket.status} onChange={(event) => setTicketDetail({ ...ticketDetail, ticket: { ...ticketDetail.ticket, status: event.target.value } })}>{['Open', 'Assigned', 'In Progress', 'Resolved', 'Closed'].map((value) => <option key={value}>{value}</option>)}</select></label><label className="field-label">Assign to<select value={assignment} onChange={(event) => setAssignment(event.target.value)}><option value="">Unassigned</option><optgroup label="Field engineers">{assignmentOptions.engineers.map((person) => <option value={`engineer:${person._id}`} key={`engineer-${person._id}`}>{person.name} · {person.mobile}</option>)}</optgroup><optgroup label="Service team">{assignmentOptions.serviceUsers.map((person) => <option value={`service:${person._id}`} key={`service-${person._id}`}>{person.name}</option>)}</optgroup></select></label></div>
        <label className="field-label">Internal note <textarea value={internalNote} onChange={(event) => setInternalNote(event.target.value)} maxLength={2000} rows="2" placeholder="Add an internal update for the service team" /></label>
        <label className="field-label">Resolution notes <textarea value={resolutionNotes} onChange={(event) => setResolutionNotes(event.target.value)} maxLength={3000} rows="2" placeholder="Record how this issue was resolved" /></label>
        <div className="detail-section"><span className="eyebrow">STATUS TIMELINE</span><div className="audit-list">{ticketDetail.ticket.statusHistory?.map((entry, index) => <div className="audit-entry" key={`${entry.status}-${entry.at}-${index}`}><i /><span><b>{entry.status}</b><small>{entry.changedBy} · {new Date(entry.at).toLocaleString('en-IN')}</small></span></div>)}</div></div>
        {ticketDetail.ticket.auditTrail?.length > 0 && <div className="detail-section"><span className="eyebrow">INTERNAL AUDIT & NOTES</span><div className="audit-list">{ticketDetail.ticket.auditTrail.map((entry, index) => <div className="audit-entry" key={`${entry.action}-${entry.at}-${index}`}><i /><span><b>{entry.action === 'note' ? 'Internal note' : entry.action === 'assignment' ? 'Assignment' : entry.action === 'resolution' ? 'Resolution' : entry.action}</b><small>{entry.message}</small><small>{entry.changedBy} · {new Date(entry.at).toLocaleString('en-IN')}</small></span></div>)}</div></div>}
        <div className="detail-section"><span className="eyebrow">MACHINE HISTORY</span><div className="machine-history">{ticketDetail.machineHistory.installation ? <article><b>Installation</b><small>{new Date(ticketDetail.machineHistory.installation.installationDate).toLocaleDateString('en-IN')} · {ticketDetail.machineHistory.installation.engineerName || 'Engineer'}</small><small>{ticketDetail.machineHistory.installation.siteAddress}</small>{ticketDetail.machineHistory.installation.serviceReport?.engineerRemark && <small>Engineer's remark: {ticketDetail.machineHistory.installation.serviceReport.engineerRemark}</small>}{ticketDetail.machineHistory.installation.serviceReport?.invoiceCopy?.url && <a href={ticketDetail.machineHistory.installation.serviceReport.invoiceCopy.url} target="_blank" rel="noreferrer">View invoice copy (PDF)</a>}</article> : <article><b>No installation record</b></article>}{ticketDetail.machineHistory.customer && <article><b>Customer registration</b><small>{ticketDetail.machineHistory.customer.name} · {ticketDetail.machineHistory.customer.mobile}</small></article>}{ticketDetail.machineHistory.tickets.map((item) => <article key={item._id}><b>{item.ticketNumber} · {item.issueCategory}</b><small>{item.status} · {new Date(item.createdAt).toLocaleDateString('en-IN')}</small></article>)}</div></div>
        <div className="ticket-detail-actions"><button className="button button-outline" onClick={() => { setSelected(null); setTicketDetail(null); }}>Close</button><button className="button button-primary" onClick={updateTicket}><Check size={15} /> Save ticket updates</button></div>
      </>}
    </section></div>}
  </div>;
}

function QRGenerator() {
  const [quantity, setQuantity] = useState(12);
  const [productType, setProductType] = useState('');
  const [model, setModel] = useState('');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function generate(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { const data = await request('/machines/generate', { method: 'POST', body: JSON.stringify({ quantity: Number(quantity), productType, model }) }); setItems(data.machines); }
    catch (exception) { setError(exception.message); } finally { setBusy(false); }
  }
  return <div className="data-page"><div className="page-heading"><div><span className="eyebrow">MACHINE MANAGEMENT</span><h1>QR code generator</h1><p>Create unique, scan-ready identifiers for your equipment.</p></div></div><div className="qr-layout"><section className="panel qr-form-panel"><div className="qr-emblem"><QrCode size={25} /></div><h2>Generate machine codes</h2><p className="muted">Each code links directly to installation, registration and service support.</p><form className="form-stack" onSubmit={generate}><label className="field-label">Number of machines<input type="number" min="1" max="500" value={quantity} onChange={(event) => setQuantity(event.target.value)} required /><small>Generate between 1 and 500 codes at once.</small></label><label className="field-label">Product type <span className="optional">OPTIONAL</span><input value={productType} onChange={(event) => setProductType(event.target.value)} placeholder="e.g. Hydraulic lift" /></label><label className="field-label">Model <span className="optional">OPTIONAL</span><input value={model} onChange={(event) => setModel(event.target.value)} placeholder="e.g. NL-4000" /></label>{error && <div className="alert-error">{error}</div>}<button className="button button-primary button-full" disabled={busy}>{busy ? 'Generating codes…' : <><QrCode size={17} /> Generate {quantity} codes</>}</button></form></section><section className="qr-explainer"><span className="eyebrow">HOW IT WORKS</span><h2>One scan.<br /><em>Every next step.</em></h2><div className="qr-steps"><span><i>01</i><b>Print & attach</b><small>Each QR code is unique to one machine.</small></span><span><i>02</i><b>Install & register</b><small>Engineers and customers scan the same code.</small></span><span><i>03</i><b>Stay connected</b><small>Customers can request service any time.</small></span></div></section></div>
    {items.length > 0 && <section className="panel generated-panel"><div className="panel-heading"><div><span className="eyebrow">READY TO PRINT</span><h2>{items.length} machine codes generated</h2></div><div className="qr-download-actions"><button className="button button-outline" onClick={() => window.print()}><Download size={16} /> Print sticker sheet</button><button className="button button-outline" onClick={() => downloadFile(`/machines/qr.pdf?ids=${items.map((item) => item.id).join(',')}`, 'machine-qr-sticker-sheet.pdf').catch((exception) => setError(exception.message))}><FileSpreadsheet size={16} /> Download PDF</button><button className="button button-outline" onClick={() => downloadFile(`/machines/qr.zip?ids=${items.map((item) => item.id).join(',')}`, 'machine-qr-codes.zip').catch((exception) => setError(exception.message))}><Download size={16} /> Download PNG ZIP</button></div></div><div className="qr-grid">{items.map((item) => <article className="qr-card" key={item.machineCode}><img src={`/api/qr/${item.machineCode}.png`} alt={`QR code ${item.machineCode}`} /><b>{item.machineCode}</b><small>SCAN FOR INSTALLATION & SERVICE</small></article>)}</div></section>}
  </div>;
}

function TeamPage() {
  const [passwordUser, setPasswordUser] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [confirmUserPassword, setConfirmUserPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [team, setTeam] = useState([]);
  const [engineers, setEngineers] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', email: '', mobile: '', password: '', role: 'service' });
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [teamSearch, setTeamSearch] = useState('');
  const [toast, setToast] = useState('');
  const refresh = useCallback(() => Promise.all([request('/users').then((data) => setTeam(data.items)), request('/engineers').then((data) => setEngineers(data.items))]).catch((exception) => setError(exception.message)), []);
  useEffect(() => { refresh(); }, [refresh]);
  async function addUser(event) {
    event.preventDefault(); setError('');
    try {
      const engineer = form.role === 'engineer';
      await request(engineer ? '/engineers' : '/users', { method: 'POST', body: JSON.stringify(engineer ? { name: form.name, mobile: form.mobile, password: form.password } : { name: form.name, email: form.email, password: form.password, role: form.role }) });
      setForm({ name: '', email: '', mobile: '', password: '', role: form.role }); setToast('Team member added.'); refresh(); setTimeout(() => setToast(''), 2500);
    } catch (exception) { setError(exception.message); }
  }
  function toggleUserPassword(id) {
    setPasswordUser(current => current === id ? '' : id);
    setNewUserPassword(''); setConfirmUserPassword(''); setPasswordError('');
  }
  async function updateUserPassword(event, person) {
    event.preventDefault(); setPasswordError('');
    if (newUserPassword !== confirmUserPassword) { setPasswordError('The passwords do not match.'); return; }
    if (person.role !== 'engineer' && new TextEncoder().encode(newUserPassword).length > 72) { setPasswordError('Use a password of at most 72 UTF-8 bytes.'); return; }
    setPasswordBusy(true);
    try {
      await request(`/${person.role === 'engineer' ? 'engineers' : 'users'}/${person._id}/password`, { method: 'PATCH', body: JSON.stringify({ password: newUserPassword }) });
      setPasswordUser(''); setNewUserPassword(''); setConfirmUserPassword('');
      setToast(`Password updated for ${person.name}. Use the new password at the next sign-in.`);
      setTimeout(() => setToast(''), 5000);
    } catch (exception) { setPasswordError(exception.message); }
    finally { setPasswordBusy(false); }
  }
  const members = [...team, ...engineers.map(person => ({ ...person, role: 'engineer', department: 'Engineer' }))];
  const filteredMembers = members.filter(person => (departmentFilter === 'all' || (person.department || (person.role === 'service' ? 'Service' : person.role === 'sales' ? 'Sales' : 'Admin')).toLowerCase() === departmentFilter) && [person.name, person.email, person.mobile].filter(Boolean).join(' ').toLowerCase().includes(teamSearch.trim().toLowerCase()));
  return <div className="data-page">
    <div className="page-heading"><div><span className="eyebrow">ACCESS MANAGEMENT</span><h1>Your team</h1><p>Manage the people who keep every machine moving.</p></div></div>
    {error && <div className="alert-error">{error}</div>}
    <div className="team-grid team-grid-unified">
      <section className="panel team-panel">
        <div className="panel-heading"><div><span className="eyebrow">TEAM MANAGEMENT</span><h2>Team members</h2></div></div>
        <form className="team-add-form" onSubmit={addUser}>
          <input required placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input required type={form.role === 'engineer' ? 'tel' : 'email'} placeholder={form.role === 'engineer' ? 'Mobile number' : 'Work email'} value={form.role === 'engineer' ? form.mobile : form.email} onChange={(e) => setForm({ ...form, [form.role === 'engineer' ? 'mobile' : 'email']: e.target.value })} />
          <input required minLength={form.role === 'engineer' ? 8 : 12} type="password" placeholder={form.role === 'engineer' ? 'Password (8+ chars)' : 'Password (12+ chars)'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <select aria-label="Department" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="service">Service</option><option value="sales">Sales</option><option value="admin">Admin</option><option value="it">IT</option><option value="purchase">Purchase</option><option value="engineer">Engineer</option></select>
          <button className="button button-primary button-sm"><Plus size={15} /> Add</button>
        </form>
                <div className="team-member-filters"><input aria-label="Search team members" placeholder="Search name, email or mobile" value={teamSearch} onChange={e => setTeamSearch(e.target.value)} /><select aria-label="Filter team department" value={departmentFilter} onChange={e => setDepartmentFilter(e.target.value)}><option value="all">All departments</option>{['Service', 'Sales', 'Admin', 'IT', 'Purchase', 'Engineer'].map(department => <option key={department} value={department.toLowerCase()}>{department}</option>)}</select><small>{filteredMembers.length} of {members.length} members</small></div>
        <div className="team-list">{filteredMembers.map((person) => <div className="team-user-member" key={person.role + person._id}>
          <div className="team-row"><span className="profile-avatar">{person.name[0]}</span><span><b>{person.name}</b><small>{person.email || person.mobile}</small></span><span className="role-pill">{person.systemAdmin ? 'System admin' : person.department || person.role}</span><EmployeeDeleteButton employee={person} disabled={passwordBusy} onDeleted={() => { refresh(); setToast('Employee deleted. History retained.'); }} /><button type="button" className="button button-outline button-sm team-password-toggle" disabled={passwordBusy} aria-expanded={passwordUser === person.role + ':' + person._id} aria-controls={`password-form-${person.role}-${person._id}`} onClick={() => toggleUserPassword(person.role + ':' + person._id)}>Change password</button></div>
          {passwordUser === person.role + ':' + person._id && <form id={`password-form-${person.role}-${person._id}`} className="team-user-password-form form-stack" onSubmit={event => updateUserPassword(event, person)}>
            <label className="field-label">New password for {person.name}<input type="password" autoComplete="new-password" required minLength={person.role === 'engineer' ? 8 : 12} maxLength={person.role === 'engineer' ? 128 : 72} value={newUserPassword} onChange={event => setNewUserPassword(event.target.value)} disabled={passwordBusy} placeholder={person.role === 'engineer' ? 'New password (8–128 characters)' : 'New password (12–72 characters)'} autoFocus /></label>
            <label className="field-label">Confirm new password<input type="password" autoComplete="new-password" required minLength={person.role === 'engineer' ? 8 : 12} maxLength={person.role === 'engineer' ? 128 : 72} value={confirmUserPassword} onChange={event => setConfirmUserPassword(event.target.value)} disabled={passwordBusy} placeholder="Enter the new password again" /></label>
            {passwordError && <div className="alert-error" role="alert">{passwordError}</div>}
            <div className="team-password-actions"><button className="button button-primary button-sm" disabled={passwordBusy}>{passwordBusy ? 'Updating…' : 'Update password'}</button><button type="button" className="button button-outline button-sm" disabled={passwordBusy} onClick={() => toggleUserPassword(person.role + ':' + person._id)}>Cancel</button></div>
          </form>}
        </div>)}</div>{!filteredMembers.length && <p className="empty-state">No team members match this filter.</p>}
      </section>

    </div>
    {toast && <div className="toast"><Check size={16} />{toast}</div>}
  </div>;
}

function NotFound() { return <PublicShell label="PAGE NOT FOUND"><div className="public-card center"><span className="error-icon"><CircleHelp size={27} /></span><span className="eyebrow">404 — LOST IN THE WORKSHOP?</span><h2>This page took a wrong turn.</h2><p className="muted">The link may have expired, or the page has moved.</p><a href="/login" className="button button-primary">Back to team portal <ArrowRight size={16} /></a></div></PublicShell>; }
