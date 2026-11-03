import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera } from 'lucide-react';

export default function EngineerInstallation() {
  const [code, setCode] = useState(''); const [error, setError] = useState(''); const [camera, setCamera] = useState(false);
  const id = 'installation-camera-' + useId().replace(/:/g, ''); const navigate = useNavigate();
  function open(value) {
    try {
      let clean = value.trim();
      if (/^https?:\/\//i.test(clean)) {
        const match = new URL(clean).pathname.match(/^\/(?:m|engineer)\/([a-z\d]+)(?:\/engineer)?\/?$/i);
        if (!match) throw new Error('Scan the machine QR supplied with the installation order.');
        clean = match[1];
      }
      if (!/^[a-z\d]{1,128}$/i.test(clean)) throw new Error('Enter a valid machine code or installation QR URL.');
      navigate('/m/' + encodeURIComponent(clean.toUpperCase()) + '/engineer');
    } catch (e) { setError(e.message); }
  }
  useEffect(() => {
    if (!camera) return; let disposed = false; let scanner;
    import('html5-qrcode').then(({ Html5QrcodeScanner }) => {
      if (disposed) return;
      scanner = new Html5QrcodeScanner(id, { fps: 10, qrbox: { width: 220, height: 220 } }, false);
      scanner.render(value => open(value), () => {});
    }).catch(e => setError(e.message));
    return () => { disposed = true; scanner?.clear().catch(() => {}); };
  }, [camera, id]);
  return <section><div className="staff-welcome"><span className="eyebrow">MACHINE SETUP</span><h1>Installation</h1><p>Scan the machine QR from the order handoff or enter its code to open the installation form.</p></div><form className="panel form-stack" onSubmit={e => { e.preventDefault(); open(code); }}><label className="field-label">Machine code or QR URL<input required value={code} onChange={e => { setCode(e.target.value); setError(''); }} placeholder="Enter machine code" autoCapitalize="characters" autoComplete="off" /></label><button type="submit" className="button button-primary">Open installation</button><button type="button" className="button button-outline" onClick={() => setCamera(!camera)}><Camera size={18} />{camera ? 'Close camera' : 'Scan QR with camera'}</button>{camera && <div id={id} className="qr-camera" />}{error && <div className="alert-error" role="alert">{error}</div>}<p className="muted">Camera access requires HTTPS or localhost. Customer details appear after engineer verification.</p></form></section>;
}
