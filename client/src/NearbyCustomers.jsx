import { useEffect, useRef, useState } from 'react';
import { MapPin, Navigation, Phone } from 'lucide-react';
import { request } from './api.js';
import './nearby.css';
export default function NearbyCustomers({ token }) {
  const [radius, setRadius] = useState('10000'); const [position, setPosition] = useState(null);
  const [data, setData] = useState(null); const [error, setError] = useState(''); const [locating, setLocating] = useState(false); const [loading, setLoading] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  function locate() {
    setError('');
    if (!window.isSecureContext) { setError('Location needs HTTPS. On this computer, localhost also works.'); return; }
    if (!navigator.geolocation) { setError('Location is unavailable in this browser.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(p => { if (mounted.current) { setPosition({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); setLocating(false); } }, e => { if (mounted.current) { setError(e.code === 1 ? 'Location permission denied. Allow location in your browser, then try again.' : 'Could not get your location. Check GPS and try again.'); setLocating(false); } }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }
  useEffect(() => {
    if (!position) return;
    const controller = new AbortController(); setLoading(true); setError(''); setData(null);
    request(`/customers/nearby?lat=${position.lat}&lng=${position.lng}&radius=${radius}`, { signal: controller.signal, headers: { Authorization: `Bearer ${token}` } }).then(result => { if (!controller.signal.aborted) setData(result); }).catch(e => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [position, radius, token]);
  return <section className="nearby-page"><div className="staff-welcome"><span className="eyebrow">PLAN YOUR NEXT VISIT</span><h1>Nearby customers</h1><p>Find existing customers near your current location.</p></div>
    <div className="panel nearby-controls"><label className="field-label">Search radius<select value={radius} onChange={e => setRadius(e.target.value)}>{[1, 5, 10, 25, 50, 100].map(km => <option key={km} value={km * 1000}>{km} km</option>)}</select></label><button className="button button-primary" disabled={locating || loading} onClick={locate}><Navigation size={18} />{locating ? 'Finding your location…' : position ? 'Refresh location' : 'Use my location'}</button>{position && <small>GPS accuracy: approximately {Math.round(position.accuracy)} m. Distances are straight-line estimates.</small>}</div>
    {error && <div className="alert-error" role="alert">{error}</div>}{loading && <p role="status">Finding nearby customers…</p>}
    {!position && !error && <div className="panel finance-empty"><MapPin size={28} /><p>Tap Use my location to find customers. Your search location is used for this request.</p></div>}
    {data && <><p role="status">{data.items.length} customers within {Number(radius) / 1000} km{data.limited ? ' · Showing the nearest 100' : ''}</p>{data.missingLocation > 0 && <div className="info-note">{data.missingLocation} customer records have no saved location and are excluded. Save an address or capture GPS in their customer details.</div>}<div className="nearby-results">{data.items.map(c => <article className="panel nearby-card" key={c.recordType + c._id}><div className="nearby-title"><h2>{c.name}</h2><b>{c.distanceMeters < 1000 ? `${Math.round(c.distanceMeters)} m` : `${(c.distanceMeters / 1000).toFixed(1)} km`}</b></div><p>{c.address || 'No address recorded'}</p>{c.productType && <p>{c.productType} {c.model} {c.serialNumber}</p>}<div className="nearby-actions"><a className="button button-outline" href={`tel:${c.mobile.replace(/[^+\d]/g, '')}`}><Phone size={16} />{c.mobile}</a><a className="button button-primary" href={`https://www.google.com/maps/dir/?api=1&destination=${c.geoLocation.coordinates[1]},${c.geoLocation.coordinates[0]}`} target="_blank" rel="noreferrer"><Navigation size={16} />Directions</a></div></article>)}</div>{!data.items.length && <div className="panel finance-empty">No customers with saved locations in this radius. Try a larger radius.</div>}</>}
  </section>;
}
