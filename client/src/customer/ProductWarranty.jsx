import './product-warranty.css';

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Not recorded';
}

export default function ProductInvoiceDetails({ machine }) {
  return <section className="product-warranty" aria-label="Invoice and installation details"><dl>
    <div><dt>Invoice number</dt><dd>{machine.invoiceNumber || 'Not recorded'}</dd></div>
    <div><dt>Invoice date</dt><dd>{formatDate(machine.invoiceDate)}</dd></div>
    <div><dt>Installation date</dt><dd>{formatDate(machine.installationDate)}</dd></div>
  </dl></section>;
}
