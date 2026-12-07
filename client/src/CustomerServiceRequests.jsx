import { useState } from 'react';
import { Link } from 'react-router-dom';
import { createRequestId } from './request-id.js';
import { request } from './api.js';
import ServiceTicketForm from './ServiceTicketForm.jsx';
import { ticketProductText } from './ticket-products.js';

export default function CustomerServiceRequests({ token, products = [] }) {
  const [creating, setCreating] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(null), [tickets, setTickets] = useState(null);
  const [submissionKey, setSubmissionKey] = useState(() => createRequestId());
  const eligible = products.filter(product => !product.status || ['installed', 'registered'].includes(product.status));
  const headers = { Authorization: 'Bearer ' + token };
  async function submit(values) {
    setBusy(true); setError('');
    try {
      const result = await request('/tickets', { method: 'POST', headers: { ...headers, 'Idempotency-Key': submissionKey }, body: JSON.stringify({ ...values, machineId: values.affectedMachineIds[0] }) });
      setDone(result.ticket); setCreating(false); setTickets(null);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function history() {
    setBusy(true); setError('');
    try { setTickets((await request('/tickets/mine', { headers })).items); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (creating) return <section className="panel qr-management"><ServiceTicketForm machine={eligible[0]} onSubmit={submit} busy={busy} error={error} uploadToken={token} onBack={() => { setCreating(false); setError(''); }} /></section>;
  return <section className="panel qr-management customer-service-requests"><h2>Service requests</h2>
    {done && <p className="info-note" role="status">Service request {done.ticketNumber} submitted. Recorded {new Date(done.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (IST). <Link to={'/track/' + done.ticketNumber}>Track service request</Link></p>}
    {error && <p className="alert-error" role="alert">{error}</p>}
    <div className="attendance-actions"><button className="button button-primary" disabled={busy || !eligible.length} onClick={() => { setSubmissionKey(createRequestId()); setDone(null); setError(''); setCreating(true); }}>Raise a service request</button><button className="button button-outline" disabled={busy} onClick={history}>View my service requests</button></div>
    {!eligible.length && <p className="muted">An installed product must be linked to your account before requesting service.</p>}
    {tickets && <div>{tickets.length ? tickets.map(ticket => <article className="qr-detail-item" key={ticket.ticketNumber}><Link to={'/track/' + ticket.ticketNumber}>Track request</Link><b>{ticket.ticketNumber} · {ticket.status}</b><p>{ticketProductText(ticket, 'productName')} · Product no.: {ticketProductText(ticket, 'productNumber')} · Model: {ticketProductText(ticket, 'model')}</p><p>{ticket.issueCategory} · {new Date(ticket.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (IST)<br />{ticket.description}</p></article>) : <p>No service requests yet.</p>}</div>}
  </section>;
}
