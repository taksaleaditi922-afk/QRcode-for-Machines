import DocumentsViewer from './DocumentsViewer.jsx';
import StaffHistory from './StaffHistory.jsx';
import BrandLogo from './BrandLogo.jsx';
import EngineerInstallation from './EngineerInstallation.jsx';
import EngineerAssignments from './EngineerAssignments.jsx';
import EngineerAttendance from './EngineerAttendance.jsx';
import AttendanceControls from './AttendanceControls.jsx';
import SalesWorkspace from './SalesWorkspace.jsx';
import SalesPayments from './SalesPayments.jsx';
import NearbyCustomers from './NearbyCustomers.jsx';
import { loginDestination } from './qr/scan-session.js';
import FieldAppShell from './FieldAppShell.jsx';
import FinanceWorkspace from './FinanceWorkspace.jsx';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { request } from './api.js';
import CustomerDirectory from './CustomerDirectory.jsx';
import './field.css';
const readUser = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
export function SalesLogin() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const navigate = useNavigate();
  async function submit(e) { e.preventDefault(); setBusy(true); setError(''); try { const data = await request('/auth/sales/login', { method: 'POST', body: JSON.stringify({ email, password }) }); localStorage.setItem('sales-token', data.token); localStorage.setItem('sales-user', JSON.stringify(data.user)); localStorage.setItem('vr1-active-role', 'sales'); navigate(loginDestination('/sales'), { replace: true }); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  return <main className="field-login"><div className="field-login-brand"><BrandLogo /><small>Field App</small></div><section className="panel field-login-card"><span className="eyebrow">Salesperson sign in</span><h1>Sales workspace</h1><p>Update customers, record payments and track your expense claims.</p><form className="form-stack" onSubmit={submit}><label className="field-label">Work email<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label><label className="field-label">Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>{error && <div className="alert-error" role="alert">{error}</div>}<button className="button button-primary button-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in as salesperson'}</button></form><nav className="field-login-links"><Link to="/login">Admin login</Link><Link to="/engineer/login">Engineer login</Link></nav></section></main>;
}
export default function FieldPortal({ engineer = false, expenses = false, quotations = false, nearby = false, payments = false, attendance = false, installation = false, assignments = false, productResources = false, documents = false, history = false }) {
  const prefix = engineer ? 'engineer' : 'sales';
  const token = localStorage.getItem(prefix + '-token');
  const localUser = readUser(prefix + '-user');
  const active = history ? 'history' : documents ? 'documents' : productResources ? 'product-resources' : installation ? 'installation' : assignments ? 'assignments' : attendance ? 'attendance' : payments ? 'payments' : nearby ? 'nearby' : expenses ? 'expenses' : quotations ? 'quotations' : 'customers';
  const [user, setUser] = useState(null);
  const [access, setAccess] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const call = (path, options = {}) => request(path, { ...options, headers: { Authorization: `Bearer ${token}` } });
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    Promise.all([call('/field/session', { signal: controller.signal }), call('/access-control/me', { signal: controller.signal })]).then(([data, access]) => {
      if (data.user.role !== prefix) throw new Error('Use the correct login for this portal.');
      setAccess(access);
      setUser(data.user);
    }).catch(e => { if (!controller.signal.aborted) { setError(e.message); if ([401, 403].includes(e.status)) { localStorage.removeItem(prefix + '-token'); localStorage.removeItem(prefix + '-user'); navigate(engineer ? '/engineer' : '/sales/login', { replace: true }); } } }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, prefix]);
  function logout() {
    localStorage.removeItem(prefix + '-token'); localStorage.removeItem(prefix + '-user');
    navigate(engineer ? '/engineer' : '/sales/login', { replace: true });
  }
  if (!token || !localUser) return <Navigate to={engineer ? '/engineer' : '/sales/login'} replace />;
  const blocked = active === 'attendance' && access?.['attendance.page'] === 'hidden' || active === 'quotations' && access?.['sales.quotations'] === 'hidden';
  return <FieldAppShell role={prefix} user={user} hideNavigation={!user} active={active} access={access} onLogout={logout}>
    {error && <div className="alert-error" role="alert">{error}</div>}
    {!user ? <p role="status">{loading ? 'Verifying your account…' : 'Your account could not be verified. Sign out and sign in again.'}</p> : <>
      {blocked ? <p className="info-note" role="status">This workspace is disabled for your account.</p> : active === 'history' ? <StaffHistory token={token} role={prefix} /> : active === 'documents' || active === 'product-resources' ? <DocumentsViewer token={token} user={user} /> : active === 'installation' ? <EngineerInstallation /> : active === 'assignments' ? <EngineerAssignments token={token} /> : active === 'attendance' ? engineer ? <EngineerAttendance token={token} /> : <><div className="staff-welcome"><span className="eyebrow">YOUR WORK HOURS</span><h1>Attendance</h1><p>Record your daily work hours, breaks and requests.</p></div><AttendanceControls token={token} /></> : active === 'quotations' ? <SalesWorkspace user={user} token={token} fieldMode canEditQuotations={access?.['sales.quotations'] === 'edit'} /> : active === 'payments' ? <SalesPayments token={token} /> : active === 'nearby' ? <NearbyCustomers token={token} /> : active === 'expenses' ? <FinanceWorkspace token={token} /> : active === 'customers' ? <>
        <div className="staff-welcome"><span className="eyebrow">{engineer ? 'YOUR FIELD WORKSPACE' : `HELLO, ${user.name.split(' ')[0].toUpperCase()}`}</span><h1>Customers</h1><p>{engineer ? 'Find customer contacts and equipment details while on the move.' : 'Find customers and update their details.'}</p></div>
        <CustomerDirectory token={token} role={user.role} />
      </> : null}
    </>}
  </FieldAppShell>;
}
