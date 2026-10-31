import { useEffect, useState } from 'react';
import { discardLink, readQueue, syncLinks } from './offline-queue.js';
import './qr.css';
export default function QRQueue({ engineerId, token }) {
  const [items, setItems] = useState(() => readQueue(engineerId)); const [busy, setBusy] = useState(false);
  useEffect(() => {
    const update = () => setItems(readQueue(engineerId));
    const sync = () => { if (navigator.onLine) syncLinks(engineerId, token).catch(() => {}); };
    update(); sync(); window.addEventListener('online', sync); window.addEventListener('qr-queue:changed', update);
    return () => { window.removeEventListener('online', sync); window.removeEventListener('qr-queue:changed', update); };
  }, [engineerId, token]);
  if (!items.length) return null;
  return <section className="panel qr-queue"><h3>{items.length} QR link{items.length > 1 ? 's' : ''} pending sync</h3><p>GPS was captured on this device. Reconnect to submit. Conflicts remain here for review.</p>{items.map(item => <div className="qr-queue-item" key={item.requestId}><b>{item.code}</b><small>Captured {new Date(item.gps.capturedAt).toLocaleString('en-IN')}</small>{item.error && <span role="status">{item.error}</span>}<button className="button button-outline button-sm" onClick={() => { if (window.confirm('Discard this unsynced QR link?')) discardLink(engineerId, item.requestId); }}>Discard queued action</button></div>)}<button className="button button-primary" disabled={busy || !navigator.onLine} onClick={async () => { setBusy(true); try { await syncLinks(engineerId, token); } finally { setBusy(false); } }}>{busy ? 'Syncing…' : 'Retry sync'}</button></section>;
}
