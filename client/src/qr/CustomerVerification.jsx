import { useState } from 'react';
import { Link } from 'react-router-dom';
import { request } from '../api.js';
export default function CustomerVerification({ code, legacy = false, onVerified }) {
  const [mobile, setMobile] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { const data = await request('/scan/access', { method: 'POST', body: JSON.stringify({ code, mobile, legacy }) }); onVerified(data.token); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  const path = legacy ? '/m/' + code : '/q/' + code, back = encodeURIComponent(path);
  return <section className="qr-customer-verification"><span className="eyebrow">CUSTOMER ACCESS</span><h2>Find your machines</h2><p>Enter the owner, manager or contact number saved with your customer account.</p>{error && <div className="alert-error" role="alert">{error}</div>}<form className="form-stack" onSubmit={submit}><label className="field-label">Registered contact number<input type="tel" inputMode="tel" autoComplete="tel" required value={mobile} onChange={e => setMobile(e.target.value)} /></label><button className="button button-primary" disabled={busy}>{busy ? 'Checking number...' : 'Continue to my portal'}</button></form><nav className="qr-role-logins"><span>Staff sign in</span><Link to={'/engineer/login?returnTo=' + encodeURIComponent(legacy ? path + '/engineer' : path)}>Engineer</Link><Link to={'/sales/login?returnTo=' + back}>Salesperson</Link><Link to={'/login?returnTo=' + back}>Admin</Link></nav></section>;
}
