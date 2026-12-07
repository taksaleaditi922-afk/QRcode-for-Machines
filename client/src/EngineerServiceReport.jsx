import { useState } from 'react';
import { Check } from 'lucide-react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { Signature } from './CommissioningCertificate.jsx';
import { uploadImage } from './api.js';
import ServiceReportTemplate from './ServiceReportTemplate.jsx';

function dateAndTime(date) {
  if (!date || !Number.isFinite(new Date(date).getTime())) return ['', ''];
  const value = new Date(date);
  const dateParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const parts = Object.fromEntries(dateParts.map(part => [part.type, part.value]));
  return [parts.year + '-' + parts.month + '-' + parts.day, value.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })];
}

export default function EngineerServiceReport({ ticket, token, busy, onSubmit }) {
  const report = ticket.serviceReport;
  const [editing, setEditing] = useState(!report);
  const [signing, setSigning] = useState('');
  const [stamp, setStamp] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [values, setValues] = useState(() => {
    const [receivedDate, receivedTime] = dateAndTime(ticket.createdAt);
    const [installationDate] = dateAndTime(ticket.machine?.installationDate);
    const productValues = (key, fallback) => ticket.affectedProducts?.length ? ticket.affectedProducts.map(product => product[key]).filter(Boolean).join(', ') || fallback : fallback;
    return {
      ticketNumber: ticket.ticketNumber,
      customerName: ticket.customer?.name || '',
      address: ticket.serviceAddress || ticket.customer?.address || '',
      phone: ticket.operatorMobile || ticket.customer?.mobile || '',
      product: productValues('productName', ticket.machine?.productType || ticket.machineType),
      model: productValues('model', ticket.machine?.model),
      serialNumber: productValues('productNumber', ticket.machine?.serialNumber),
      installationDate, receivedDate, receivedTime,
      manufacturingDate: dateAndTime(ticket.machine?.manufacturingDate)[0],
      coverage: { Warranty: 'WTY', AMC: 'AMC', 'Out of Warranty': 'Paid Job' }[ticket.machine?.coverageStatus] || '',
      visitType: 'Service',
      problemReported: ticket.description,
      ...report?.template,
      diagnosis: report?.diagnosis || '',
      workDone: report?.workDone || '',
      partsUsed: report?.partsUsed || '',
      followUp: report?.followUp || ''
    };
  });
  const change = (key, value) => setValues(current => ({ ...current, [key]: value }));
  const outcome = values.callStatus === 'Call Closed' ? 'Resolved' : values.callStatus === 'Pending for Spares' ? 'Follow-up required' : 'In progress';

  async function submit(event) {
    event.preventDefault();
    if (busy || saving) return;
    setError('');
    if (!values.callStatus) { setError('Select a Call Status on the report.'); return; }
    if (stamp && (!['image/jpeg', 'image/png', 'image/webp'].includes(stamp.type) || stamp.size > 5 * 1024 * 1024)) {
      setError('Choose a JPEG, PNG or WebP stamp image up to 5 MB.');
      return;
    }
    setSaving(true);
    try {
      const stampImage = stamp ? await uploadImage(stamp, token) : report?.template?.stamp;
      const { diagnosis, workDone, partsUsed, followUp, ...template } = values;
      const saved = await onSubmit({ diagnosis, workDone, partsUsed, followUp: outcome === 'Resolved' ? '' : followUp, outcome, template: { ...template, stamp: stampImage } });
      if (saved) { setStamp(null); setEditing(false); }
    } catch (exception) { setError(exception.message); }
    finally { setSaving(false); }
  }

  if (!editing && report) return <details className="commissioning-disclosure service-report-disclosure"><summary>Service Report · Saved</summary><section className="engineer-report-submitted">
    <div className="engineer-report-heading"><Check size={17}/><b>Service report saved</b></div>
    <small>{new Date(report.submittedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (IST)</small>
    {report.template ? <ServiceReportTemplate values={{ ...report.template, diagnosis: report.diagnosis, workDone: report.workDone }} readOnly stampUrl={report.template.stamp?.url} /> : <p className="engineer-report-text">{report.reportText}</p>}
    <button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => setEditing(true)}>Update report</button>
  </section></details>;

  return <details className="commissioning-disclosure service-report-disclosure"><summary>Service Report</summary><form className="engineer-service-report" onSubmit={submit}>
    <ServiceReportTemplate values={values} onChange={change} stampUrl={report?.template?.stamp?.url} onSign={setSigning} onStamp={setStamp} />
    <Dialog open={Boolean(signing)} onClose={() => setSigning('')} fullWidth maxWidth="sm">
      <DialogTitle>{signing === 'customerSignature' ? 'Customer signature' : 'Service engineer signature'}</DialogTitle>
      <DialogContent><Signature label="Sign here" value={values[signing]} onChange={value => change(signing, value)} /></DialogContent>
      <DialogActions><Button type="button" onClick={() => setSigning('')}>Done</Button></DialogActions>
    </Dialog>
    <label className="field-label">Parts used <span className="optional">OPTIONAL</span><input maxLength={500} value={values.partsUsed} onChange={event => change('partsUsed', event.target.value)} /></label>
    {outcome !== 'Resolved' && <label className="field-label">Next steps / follow-up <span className="optional">{outcome === 'Follow-up required' ? 'REQUIRED' : 'OPTIONAL'}</span><textarea rows="2" maxLength={500} required={outcome === 'Follow-up required'} value={values.followUp} onChange={event => change('followUp', event.target.value)} /></label>}
    {error && <div className="alert-error" role="alert">{error}</div>}
    <button type="submit" className="button button-primary" disabled={busy || saving}>{busy || saving ? 'Saving report…' : outcome === 'Resolved' ? 'Submit report & resolve ticket' : 'Save service report'} <Check size={15}/></button>
  </form></details>;
}
