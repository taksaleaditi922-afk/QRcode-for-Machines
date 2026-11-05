import { useEffect, useState } from 'react';
import { request } from './api.js';
import './customer-assets.css';

export default function CustomerQRCodes({ customer, token }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    request(`/sales/customers/${customer._id}/qr-codes`, {
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal
    }).then(data => {
      if (!controller.signal.aborted) setItems(data.items);
    }).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [customer._id, token]);

  return <section className="panel customer-qr-record">
    <h2>Linked machine QR codes</h2>
    <p className="muted">These QR records stay linked to this customer and their quotations.</p>
    {loading && <p role="status">Loading linked QR codes…</p>}
    {error && <div className="alert-error" role="alert">{error}</div>}
    {!loading && !error && !items.length && <p className="muted">No machine QR codes are linked to this customer yet.</p>}
    <div className="customer-qr-grid">{items.map(item => <article key={item._id}>
      <img src={item.qrImage} alt={`QR code ${item.machineCode}`} />
      <b>{item.machineCode}</b>
      <span>{item.quotationNumber || 'No quotation number'} · {item.status}</span>
      <a href={item.qrImage} download={`${item.machineCode}.png`}>Download PNG</a>
    </article>)}</div>
  </section>;
}
