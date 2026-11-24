import { useEffect, useState } from 'react';
import { request } from './api.js';
import './customer-assets.css';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((value || 0) / 100);
const date = value => value ? new Date(value).toLocaleDateString('en-IN') : '—';

export default function CustomerAccount({ token }) {
  const [account, setAccount] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return undefined;
    const controller = new AbortController();
    setAccount(null);
    setError('');
    request('/customer/account', {
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal
    }).then(setAccount).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [token]);

  return <section className="customer-account">
    <h2>Your machines</h2>
    {error && <div className="alert-error" role="alert">{error}</div>}
    {!account && !error && <p role="status">Loading your machines?</p>}
    {account?.machines?.map(machine => <article className="customer-account-purchase" key={machine._id}>
      <b>{machine.productType || 'Machine'}</b><span>Product no.: {machine.serialNumber || 'Not recorded'}</span>
    </article>)}
    {account && !account.machines?.length && <p className="muted">No machines are linked to your verified account yet.</p>}
    <h2>Previously purchased machines</h2>
    {account?.customers.flatMap(customer => customer.purchaseHistory || []).map(item => <article className="customer-account-purchase" key={item._id}>
      <b>{item.productName} · Qty {item.quantity}</b>
      <span>{date(item.purchaseDate)}{item.serialNumber ? ' · S/N ' + item.serialNumber : ''}{item.modelNumber ? ' · Model ' + item.modelNumber : ''}</span>
      <small>{item.warrantyEndDate ? 'Warranty until ' + date(item.warrantyEndDate) : 'Warranty end date not recorded'}</small>
    </article>)}
    {account && !account.customers.some(customer => customer.purchaseHistory?.length) && <p className="muted">No mapped past purchases are available.</p>}
  </section>;
}
