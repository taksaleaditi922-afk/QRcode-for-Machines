import ProductInvoiceDetails from '../customer/ProductWarranty.jsx';
import { ResourceLinks } from '../ProductResources.jsx';
﻿const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((n || 0) / 100);
import CustomerAccount from '../CustomerAccount.jsx';
import CustomerServiceRequests from '../CustomerServiceRequests.jsx';
const date = v => v ? new Date(v).toLocaleDateString('en-IN') : 'Not recorded';
export default function ScanDetails({ data, customerView = false, token }) {
  const c = data.customer;
  return <div className="qr-scan-details">
    <section className="panel qr-management">
      <span className="eyebrow">{customerView ? 'YOUR VERIFIED CUSTOMER RECORD' : 'CUSTOMER DETAILS'}</span><h1>{c.name}</h1>
      <p><a href={'tel:' + c.mobile}>{c.mobile}</a><br />{c.address || 'Address not recorded'}</p>{c.email && <p>{c.email}</p>}
      {!customerView && <dl><div><dt>Owner</dt><dd>{c.ownerName || 'Not recorded'}</dd></div><div><dt>Manager</dt><dd>{c.managerName || 'Not recorded'} {c.managerMobile || ''}</dd></div>{c.grade && <div><dt>Credit</dt><dd>Grade {c.grade} · {c.creditDays} days</dd></div>}</dl>}
    </section>
    {customerView && token && <CustomerServiceRequests token={token} products={data.products} />}
    <section className="panel qr-management"><h2>Products & installation</h2>
      {data.products.map(p => <article className="qr-detail-item" key={p._id}><h3>{p.productType || 'Machine'}</h3><p>Product no.: {p.serialNumber || 'Not recorded'}{!customerView && <><br />Model: {p.model || 'Not recorded'}</>}</p>
        <ProductInvoiceDetails machine={p} />{customerView && <ResourceLinks id={p._id} token={token} customer />}{data.installations.filter(i => String(i.machine) === String(p._id)).map(i => <p key={i._id}>Installed {date(i.installationDate)} · {i.engineerName || 'Engineer'}<br />{i.siteAddress}{i.serviceReport?.engineerRemark && <><br />{i.serviceReport.engineerRemark}</>}</p>)}
      </article>)}{!data.products.length && <p>No product installation is recorded yet.</p>}
    </section>
    <section className="panel qr-management"><h2>Service history</h2>
      {data.serviceHistory.map(t => <article className="qr-detail-item" key={t._id}><b>{t.ticketNumber} · {t.status}</b><p>{t.issueCategory} · {date(t.createdAt)}<br />{t.description}</p>{t.resolutionNotes && <p>{t.resolutionNotes}</p>}</article>)}
      {!data.serviceHistory.length && <p>No service requests recorded.</p>}
    </section>
    <section className="panel qr-management"><h2>Payment status</h2><p>Verified payment status is not available.</p>
      {data.payment?.recordedInvoices?.length > 0 && <><h3>Recorded invoices</h3>{data.payment.recordedInvoices.map((r, i) => <p key={i}>{r.reference} · {money(r.amount)} · {r.status} (recorded)<br />{date(r.collectedDate || r.date)}</p>)}</>}
    </section>
    {customerView && token && <CustomerAccount token={token} />}
  </div>;
}
