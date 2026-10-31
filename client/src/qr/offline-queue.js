import { request } from '../api.js';
const key = id => `vr1-qr-link-queue:${id}`;
export function readQueue(id) { try { return JSON.parse(localStorage.getItem(key(id))) || []; } catch { return []; } }
function save(id, items) { localStorage.setItem(key(id), JSON.stringify(items)); window.dispatchEvent(new Event('qr-queue:changed')); }
export function queueLink(id, action) {
  const items = readQueue(id);
  if (items.some(item => item.code === action.code || item.customerType === action.customerType && item.customerId === action.customerId)) throw new Error('This QR or customer already has a queued link. Review the pending action.');
  save(id, [...items, { ...action, queuedAt: new Date().toISOString(), error: '' }]);
}
export function discardLink(id, requestId) { save(id, readQueue(id).filter(item => item.requestId !== requestId)); }
const syncing = new Set();
export async function syncLinks(id, token) {
  if (syncing.has(id)) return; syncing.add(id);
  try {
    for (const item of readQueue(id)) {
      try {
        const { code, queuedAt, error, ...body } = item;
        await request(`/customer-qr/${code}/link`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
        discardLink(id, item.requestId); window.dispatchEvent(new Event('qr-link:changed'));
      } catch(e) {
        save(id, readQueue(id).map(current => current.requestId === item.requestId ? { ...current, error: e.message } : current));
      }
    }
  } finally { syncing.delete(id); }
}
export function parseQR(value) {
  let code = String(value).trim();
  if (/^https?:\/\//i.test(code)) { const url = new URL(code); const match = url.pathname.match(/^\/q\/(QR-[A-F0-9]{24})\/?$/i); if (!match) throw new Error('Scan a VR1 customer QR URL or enter its QR code.'); code = match[1]; }
  code = code.toUpperCase();
  if (!/^QR-[A-F0-9]{24}$/.test(code)) throw new Error('Enter a valid customer QR code.');
  return code;
}
export const captureGPS = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject(new Error('GPS is unavailable. Use a device with location access.'));
  navigator.geolocation.getCurrentPosition(p => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, capturedAt: new Date().toISOString() }), () => reject(new Error('Allow GPS access to link the QR. Use HTTPS or localhost and retry.')), { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
});
