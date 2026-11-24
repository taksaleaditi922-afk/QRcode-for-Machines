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
    request(`/sales/customers/${customer._id}/products`, {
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
    <h2>Customer products</h2>
    <p className="muted">Products linked to this customer.</p>
    {loading && <p role="status">Loading products…</p>}
    {error && <div className="alert-error" role="alert">{error}</div>}
    {!loading && !error && !items.length && <p className="muted">No products are linked to this customer yet.</p>}
    <div className="customer-qr-grid">{items.map(item => <article key={item._id}>
      <b>{item.productType || 'Machine'}</b><small>Product no.: {item.serialNumber || 'Not recorded'}</small>
    </article>)}</div>
  </section>;
}
