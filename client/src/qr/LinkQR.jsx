import { useEffect, useId, useRef, useState } from 'react';
import { request } from '../api.js';
import { captureGPS, parseQR, queueLink } from './offline-queue.js';
import './qr.css';
export default function LinkQR({ customer, token, initialCode = '' }) {
  const [code, setCode] = useState(initialCode); const [show, setShow] = useState(Boolean(initialCode)); const [scannerOpen, setScannerOpen] = useState(false); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(''); const [linked, setLinked] = useState(null);
  const id = 'qr-camera-' + useId().replace(/:/g, ''); const scanner = useRef(null);
  const engineerId = (() => { try { return JSON.parse(localStorage.getItem('engineer-user'))?.id; } catch { return null; } })();
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => request(`/customer-qr/customer?customerType=${customer.recordType}&customerId=${customer._id}`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }).then(data => setLinked(data.qr)).catch(() => {});
    setLinked(null); refresh(); window.addEventListener('qr-link:changed', refresh);
    return () => { controller.abort(); window.removeEventListener('qr-link:changed', refresh); };
  }, [customer._id, customer.recordType, token]);
  useEffect(() => {
    if (!scannerOpen) return; let disposed = false;
    import('html5-qrcode').then(({ Html5QrcodeScanner }) => {
      if (disposed) return;
      const instance = new Html5QrcodeScanner(id, { fps: 10, qrbox: (width, height) => { const size = Math.floor(Math.min(width, height, 290) * .8); return { width: size, height: size }; } }, false); scanner.current = instance;
      instance.render(value => { try { setCode(parseQR(value)); setScannerOpen(false); setMessage('QR read. Tap Link QR to capture GPS and confirm.'); } catch(e) { setMessage(e.message); } }, () => {});
    }).catch(e => setMessage(e.message));
    return () => { disposed = true; scanner.current?.clear().catch(() => {}); scanner.current = null; };
  }, [scannerOpen, id]);
  async function link(e) {
    e.preventDefault(); let action; setBusy(true); setMessage('Capturing your current GPS location…');
    try {
      const clean = parseQR(code); const gps = await captureGPS();
      action = { code: clean, customerType: customer.recordType, customerId: customer._id, gps, requestId: crypto.randomUUID() };
      if (!navigator.onLine) {
        if (!engineerId) throw new Error('Sign in as an engineer before queuing a link.');
        queueLink(engineerId, action); setMessage('Link queued on this device. It will sync after reconnection.'); setShow(false); return;
      }
      const { code: unused, ...body } = action;
      const result = await request(`/customer-qr/${clean}/link`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      setLinked(result); setShow(false); setMessage('QR linked with your installation GPS location.'); window.dispatchEvent(new Event('qr-link:changed'));
    } catch(e) {
      if (action && engineerId && (!e.status && /connect|offline|timeout|taking too long/i.test(e.message) || [502, 503, 504].includes(e.status))) {
        try { queueLink(engineerId, action); setMessage('Connection interrupted. The link is queued for safe retry.'); setShow(false); }
        catch(queueError) { setMessage(queueError.message); }
      } else setMessage(e.message);
    } finally { setBusy(false); }
  }
  return <section className="qr-link-panel"><h3>Installation QR</h3>{linked ? <p><b>{linked.code}</b><br /><small>Linked {new Date(linked.assignedAt).toLocaleString('en-IN')}</small></p> : <button type="button" className="button button-primary" onClick={() => { setShow(!show); setScannerOpen(false); }}>Link QR</button>}{message && <p className="info-note" role="status">{message}</p>}{show && !linked && <form className="form-stack" onSubmit={link}><label className="field-label">QR code or scanned URL<input required value={code} onChange={e => setCode(e.target.value)} autoCapitalize="characters" placeholder="QR-…" /></label><button type="button" className="button button-outline" onClick={() => setScannerOpen(!scannerOpen)}>{scannerOpen ? 'Close camera' : 'Scan with camera'}</button>{scannerOpen && <div id={id} className="qr-camera" />}<p className="muted">Camera and GPS require HTTPS or localhost. Location is captured when you confirm.</p><button disabled={busy} className="button button-primary">{busy ? 'Linking…' : 'Capture GPS & link QR'}</button></form>}</section>;
}
