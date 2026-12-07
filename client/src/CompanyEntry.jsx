import CustomerPortal from './customer/CustomerPortal.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Box, Button, Chip, Paper, Stack, TextField, Typography } from '@mui/material';
import { request } from './api.js';
import { captureLocation } from './location.js';
import ServiceTicketForm from './ServiceTicketForm.jsx';
import { brand } from './brand.js';
import { Printer } from 'lucide-react';
import { stickerPrintHtml } from './qr-sticker-print.js';

export function CompanyQr() {
  const [data, setData] = useState(null), [error, setError] = useState(''), [quantity, setQuantity] = useState('1'), [printing, setPrinting] = useState(false);
  const validQuantity = /^\d+$/.test(quantity) && Number(quantity) >= 1 && Number(quantity) <= 500;
  async function printStickers(event) {
    event.preventDefault(); if (!data || !validQuantity || printing) return;
    setError(''); let popup;
    try {
      const html = stickerPrintHtml(data, Number(quantity));
      popup = window.open('', '_blank');
      if (!popup) throw new Error('Allow popups to open the sticker print preview.');
      popup.opener = null; setPrinting(true);
      popup.document.open(); popup.document.write(html); popup.document.close();
      await Promise.all(Array.from(popup.document.images, image => image.decode()));
      if (!popup.closed) { popup.focus(); popup.print(); }
    } catch (error) { popup?.close(); setError(error.message || 'Unable to prepare stickers for printing.'); }
    finally { setPrinting(false); }
  }
  useEffect(() => { request('/company/qr').then(setData).catch(e => setError(e.message)); }, []);
  return <Paper sx={{ p: 3, maxWidth: 620, mx: 'auto' }}><Typography variant="h5" fontWeight={700}>Company QR code</Typography><Typography color="text.secondary" sx={{ mt: 1 }}>Print this sticker for every machine. Customers enter their registered contact number and select a linked product; engineers continue to their installation workspace.</Typography>{error && <Alert severity="error">{error}</Alert>}{data && <Stack spacing={2} sx={{ mt: 2, alignItems: 'center' }}><img src={data.image} width="220" height="220" alt="Standard company QR code" /><Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{data.url}</Typography><Box component="form" onSubmit={printStickers} sx={{display:'flex',alignItems:'center',gap:1,flexWrap:'wrap',justifyContent:'center'}}><TextField size="small" label="Stickers" type="number" value={quantity} error={!validQuantity} helperText={!validQuantity?'Enter 1-500':undefined} slotProps={{htmlInput:{min:1,max:500,step:1,'aria-label':'Number of stickers to print'}}} sx={{width:112}} onChange={e=>setQuantity(e.target.value)}/><Button type="submit" size="small" variant="contained" startIcon={<Printer size={15}/>} disabled={!validQuantity||printing}>{printing?'Preparing...':'Print stickers'}</Button></Box><Stack direction="row" spacing={1} sx={{flexWrap:'wrap',gap:1}}><Button size="small" variant="outlined" component="a" href={data.image} download="company-qr.png">Download sticker</Button><Button size="small" variant="outlined" component={Link} to="/start">Open entry page</Button></Stack></Stack>}</Paper>;
}
export default function CompanyEntry() {
  const [mobile, setMobile] = useState(''), [token, setToken] = useState(() => sessionStorage.getItem('company-customer-token') || ''), [account, setAccount] = useState(null), [machine, setMachine] = useState(null), [location, setLocation] = useState(null), [gpsError, setGpsError] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [success, setSuccess] = useState('');
  const [locating, setLocating] = useState(false);
  async function gps() {
    setLocating(true); setGpsError('');
    try { setLocation(await captureLocation()); }
    catch (error) { setGpsError(error.message); }
    finally { setLocating(false); }
  }
  const call = (path, options={}) => request(path, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const data = await request('/company/access', { method: 'POST', body: JSON.stringify({ mobile, location }) });
      const linked = await request('/company/account', { headers: { Authorization: 'Bearer ' + data.token } });
      sessionStorage.setItem('company-customer-token', data.token); setToken(data.token); setAccount(linked);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!token) return;
    let active = true;
    const load = () => request('/company/account', { headers: { Authorization: 'Bearer ' + token } }).then(data => { if (active) setAccount(data); }).catch(e => { if (active) { setError(e.message); if ([401,403].includes(e.status)) { sessionStorage.removeItem('company-customer-token'); setToken(''); setAccount(null); setMachine(null); } } });
    load(); const timer = setInterval(load, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [token]);
  function signOut() {
    sessionStorage.removeItem('company-customer-token'); setToken(''); setAccount(null); setMachine(null); setMobile(''); setSuccess(''); setError('');
  }
  async function createServiceRequest(values, { idempotencyKey }) {
    setBusy(true); setError('');
    try {
      const data = await call('/tickets', { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify({ ...values, machineId: machine._id }) });
      setSuccess(`Service request ${data.ticket.ticketNumber} submitted. Track its progress below.`);
      setAccount(current => ({ ...current, ticketSummary: current?.ticketSummary ? { ...current.ticketSummary, active: current.ticketSummary.active + 1 } : undefined, tickets: [data.ticket, ...(current?.tickets || []).filter(ticket => ticket.ticketNumber !== data.ticket.ticketNumber)] }));
      setMachine(null);
    } finally { setBusy(false); }
  }
  return <CustomerPortal token={token} account={account} mobile={mobile} setMobile={setMobile} busy={busy} error={error} success={success} location={location} gpsError={gpsError} locating={locating} onGps={gps} onLogin={submit} onLogout={signOut} onService={item => { setMachine(item); setSuccess(''); setError(''); }}>
    {token && machine ? <ServiceTicketForm key={machine._id} machine={machine} uploadToken={token} busy={busy} error={error} onBack={() => { setMachine(null); setError(''); }} onSubmit={createServiceRequest}/> : null}
  </CustomerPortal>;
}
