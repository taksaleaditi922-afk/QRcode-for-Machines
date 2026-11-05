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
    <h2>Your quotations</h2>
    {error && <div className="alert-error" role="alert">{error}</div>}
    {!account && !error && <p role="status">Loading your account…</p>}
    {account?.quotations.map(quote => <article className="customer-account-quote" key={quote._id}>
      <header><b>{quote.number}</b><span>{quote.status}</span></header>
      <p>{date(quote.createdAt)} · Valid until {date(quote.validUntil)} · <b>{money(quote.totals?.total)}</b></p>
      <details>
        <summary>Quotation details</summary>
        <ul>{quote.items.map((item, index) => <li key={item.product || index}>{item.name} · Qty {item.quantity} · {item.make || ''} {item.model || ''}</li>)}</ul>
        {quote.terms && <p>{quote.terms}</p>}
        {quote.qrCodes?.length > 0 && <div className="customer-account-qrs">
          <b>Linked machine QR codes</b>
          {quote.qrCodes.map(machine => <a href={machine.qrUrl} key={machine._id} target="_blank" rel="noreferrer">
            <img src={machine.qrImage} alt={'Machine QR ' + machine.machineCode} />
            <span>{machine.machineCode} · {machine.status}</span>
          </a>)}
        </div>}
      </details>
    </article>)}
    {account && !account.quotations.length && <p className="muted">No quotations are linked to your verified account.</p>}
    <h2>Mapped past purchases</h2>
    {account?.customers.flatMap(customer => customer.purchaseHistory || []).map(item => <article className="customer-account-purchase" key={item._id}>
      <b>{item.productName} · Qty {item.quantity}</b>
      <span>{date(item.purchaseDate)}{item.serialNumber ? ' · S/N ' + item.serialNumber : ''}{item.modelNumber ? ' · Model ' + item.modelNumber : ''}</span>
      <small>{item.warrantyEndDate ? 'Warranty until ' + date(item.warrantyEndDate) : 'Warranty end date not recorded'}</small>
    </article>)}
    {account && !account.customers.some(customer => customer.purchaseHistory?.length) && <p className="muted">No mapped past purchases are available.</p>}
  </section>;
}
