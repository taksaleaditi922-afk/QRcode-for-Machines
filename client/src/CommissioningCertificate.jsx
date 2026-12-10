import { currentIST } from './report-time.js';
import { ReportFooter, ReportLetterhead, reportHotline } from './ReportBranding.jsx';
import { useRef, useState } from 'react';
import { downloadFile, request } from './api.js';
import './commissioning-certificate.css';
import { CertificateTools, printCertificate } from './CertificateTools.jsx';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const fields = {
  partNumber: '', manufacturingNumber: '', softwareVersion: '', commissioningTime: '',
  phase: '', supplyVoltage: '', neutralEarthVoltage: '', phaseEarthVoltage: '', upsInstalled: '', trainingGiven: '',
  faqExplained: '', maintenanceTechnician: '', manualsTechnician: '',
  engineerSignature: [], customerSignature: []
};

export function newCertificate(now = new Date()) {
  const current = currentIST(now);
  return { ...fields, certificateDate: current.date, commissioningTime: current.time };
}

export function Signature({ label, value = [], onChange }) {
  const current = useRef(null);
  const [drawing, setDrawing] = useState(null);
  function point(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const clamp = n => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000;
    return [clamp((event.clientX - bounds.left) / bounds.width), clamp((event.clientY - bounds.top) / bounds.height)];
  }
  function end(event) {
    if (!current.current || current.current.id !== event.pointerId) return;
    const stroke = current.current.points;
    current.current = null;
    setDrawing(null);
    if (stroke.length > 1) onChange([...value, stroke]);
  }
  return <div className="commissioning-signature">
    <svg role="img" aria-label={label + (onChange ? ' drawing area' : '')} viewBox="0 0 400 110" preserveAspectRatio="none"
      onPointerDown={onChange ? event => {
        if (current.current || value.length >= 28 || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        current.current = { id: event.pointerId, points: [point(event)] };
        setDrawing(current.current.points);
      } : undefined} onPointerMove={onChange ? event => {
        if (current.current?.id !== event.pointerId || current.current.points.length >= 250) return;
        current.current.points.push(point(event));
        setDrawing([...current.current.points]);
      } : undefined} onPointerUp={onChange ? end : undefined} onPointerCancel={onChange ? end : undefined}>
      {[...value, ...(drawing ? [drawing] : [])].map((stroke, index) => <polyline key={index} points={stroke.map(([x, y]) => (x * 400) + ',' + (y * 110)).join(' ')} />)}
    </svg>
    {onChange && <button type="button" className="button button-outline button-sm" disabled={!value.length} onClick={() => onChange([])}>Clear signature</button>}
  </div>;
}

function CertificateFrame({ date, reference, children }) {
  const paper = useRef(null);
  return <><button type="button" className="button button-outline button-sm commissioning-print" onClick={() => printCertificate(paper.current)}>Print certificate</button><section ref={paper} className="commissioning-paper" aria-label="Installation and commissioning certificate">
    <ReportLetterhead />
    <header className="commissioning-header">
      <h2>Installation and Commissioning Certificate</h2>
      <div className="commissioning-meta">{reference && <b>Certificate no. {reference}</b>}{date}</div>
    </header>
    <div className="commissioning-notes"><b>Pre-requirements</b>
      <ol><li>Power supply should be 230 V ± 10 V, 50 Hz, and earthing should be below 5 V (N–E).</li><li>For three-phase machines, 415 V ± 10 V is the stated ideal voltage.</li><li>Civil work is to be completed by the customer as per machine requirements.</li></ol>
    </div>
    <div className="commissioning-rows">{children}</div>
    <div className="commissioning-notes"><b>Important information</b>
      <ol><li>Standard manufacturer warranty applicable.</li><li>For service call {reportHotline}.</li><li>Improper earthing or voltage voids the warranty.</li><li>CVT / UPS is mandatory for wheel balancer, ACS and wheel aligner.</li><li>All standard accessories are received with the equipment.</li></ol>
    </div>
    <ReportFooter />
  </section></>;
}

function Row({ title, children }) {
  return <div className="commissioning-row"><b>{title}</b><div className="commissioning-cell">{children}</div></div>;
}

export function CommissioningCertificate({ form, machine, linkedCustomer, engineerName, signatures, setSignatures, setCertificateScan }) {
  const register = form.register;
  const input = (key, label, options = {}) => <label className="field-label">{label}<input {...options} {...register('certificate.' + key)} /></label>;
  const answer = (key, label) => <label className="field-label">{label}<select required {...register('certificate.' + key)}><option value="">Select</option><option value="yes">Yes</option><option value="no">No</option></select></label>;
  return <><CertificateTools form={form} machine={machine} linkedCustomer={linkedCustomer} setCertificateScan={setCertificateScan} /><CertificateFrame date={input('certificateDate', 'Certificate date', { type: 'date', required: true })}>
    <Row title="Name of the customer with address">
      <label className="field-label">Customer name<input required readOnly={Boolean(linkedCustomer)} {...register('customerName', { required: true })} /></label>
      <label className="field-label">Installation site address<textarea required rows={2} {...register('siteAddress', { required: true })} /></label>
    </Row>
    <Row title="Name of the machine">
      <label className="field-label">Machine name<input required readOnly={Boolean(machine.productType)} {...register('productType', { required: true })} /></label>
      {input('partNumber', 'Part no.', { maxLength: 120 })}
      <label className="field-label">Serial no.<input required readOnly={Boolean(machine.serialNumber)} {...register('serialNumber', { required: true })} /></label>
      {input('manufacturingNumber', 'MFD no.', { maxLength: 120 })}
      <label className="field-label">Model<input readOnly={Boolean(machine.model)} {...register('model')} /></label>
      {input('softwareVersion', 'S/W version', { maxLength: 120 })}
    </Row>
    <Row title="Power supply">
      <label className="field-label">Phase<select required {...register('certificate.phase')}><option value="">Select</option><option value="1">1 phase</option><option value="3">3 phase</option></select></label>
      {input('supplyVoltage', 'Supply voltage (V)', { type: 'number', min: 0, max: 1000, step: 'any', required: true })}
      {input('neutralEarthVoltage', 'Voltage between neutral and earth (V)', { type: 'number', min: 0, max: 1000, step: 'any', required: true })}
      {input('phaseEarthVoltage', 'Voltage between phase and earth (V)', { type: 'number', min: 0, max: 1000, step: 'any' })}
    </Row>
    <Row title="Invoice no. / date">
      <label className="field-label">Invoice number<input maxLength={100} readOnly={Boolean(machine.invoiceNumber)} {...register('invoiceNumber')} /></label>
      <label className="field-label">Invoice date<input type="date" readOnly={Boolean(machine.invoiceDate)} {...register('invoiceDate')} /></label>
    </Row>
    <Row title="Date and time of installation and commissioning">
      <label className="field-label">Installation date<input type="date" required {...register('installationDate', { required: true })} /></label>
      {input('commissioningTime', 'Commissioning time (IST)', { type: 'time', required: true })}
    </Row>
    <Row title="General observation">{answer('upsInstalled', 'UPS / CVT installed')}</Row>
    <Row title="Installed by"><span>{engineerName || 'Signed-in engineer'}</span></Row>
    <Row title="Training given">{answer('trainingGiven', 'Training given')}<span className="commissioning-written-value">Training recipient name: {form.watch('trainingRecipientName')}</span><span className="commissioning-written-value">Training recipient mobile: {form.watch('trainingRecipientMobile')}</span></Row>
    <Row title="Frequently asked questions explained">{answer('faqExplained', 'Questions explained')}</Row>
    <Row title="Preventive maintenance schedule explained to">{input('maintenanceTechnician', 'Technician name', { maxLength: 160 })}</Row>
    <Row title="Manuals and CDs handed over to">{input('manualsTechnician', 'Technician name', { maxLength: 160 })}</Row>
    <Row title="Engineer remarks"><span className="commissioning-written-value">{form.watch('engineerRemark') || ' '}</span></Row>
    <Row title="Customer remarks"><span className="commissioning-written-value">{form.watch('customerRemark') || ' '}</span></Row>
    <Row title="Signature of service engineer (optional)"><Signature label="Service engineer signature" value={signatures.engineerSignature} onChange={value => setSignatures(previous => ({ ...previous, engineerSignature: value }))} /></Row>
    <Row title="Customer signature (optional)">
      <Signature label="Customer signature" value={signatures.customerSignature} onChange={value => setSignatures(previous => ({ ...previous, customerSignature: value }))} />
    </Row>
  </CertificateFrame></>;
}

export function SavedCommissioningCertificate({ installationId }) {
  const [certificate, setCertificate] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true); setError('');
    try { setCertificate(await request('/installations/' + installationId + '/certificate')); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  if (!certificate) return <div><button type="button" className="button button-outline button-sm" disabled={busy} onClick={load}>View commissioning certificate</button>{error && <p role="alert">{error}</p>}</div>;
  const yesNo = value => value === 'yes' ? 'Yes' : 'No';
  return <>{certificate.hasHardcopy && <button className="button button-outline button-sm commissioning-print" type="button" onClick={() => downloadFile('/product-resources/installation-certificate/' + installationId).catch(error => setError(error.message))}>Download hardcopy</button>}
    {error && <p role="alert">{error}</p>}
    <CertificateFrame date={certificate.certificateDate} reference={certificate.reference}>
    <Row title="Name of the customer with address"><b>{certificate.customerName}</b><span>{certificate.siteAddress}</span></Row>
    <Row title="Name of the machine"><b>{certificate.productType}</b><span>Part no. {certificate.partNumber || '—'} · Serial no. {certificate.serialNumber}</span><span>MFD no. {certificate.manufacturingNumber || '—'} · Model {certificate.model || '—'} · S/W version {certificate.softwareVersion || '—'}</span></Row>
    <Row title="Power supply"><span>{certificate.phase} phase · {certificate.supplyVoltage} V</span><span>Neutral to earth: {certificate.neutralEarthVoltage} V</span>{certificate.phaseEarthVoltage != null && <span>Phase to earth: {certificate.phaseEarthVoltage} V</span>}</Row>
    <Row title="Invoice no. / date">{certificate.invoiceNumber || '—'} / {certificate.invoiceDate || '—'}</Row>
    <Row title="Date and time of installation and commissioning">{certificate.installationDate} · {certificate.commissioningTime} IST</Row>
    <Row title="UPS / CVT installed">{yesNo(certificate.upsInstalled)}</Row>
    <Row title="Installed by">{certificate.engineerName}</Row>
    <Row title="Training given">{yesNo(certificate.trainingGiven)}</Row>
    <Row title="Frequently asked questions explained">{yesNo(certificate.faqExplained)}</Row>
    <Row title="Preventive maintenance schedule explained to">{certificate.maintenanceTechnician || '—'}</Row>
    <Row title="Manuals and CDs handed over to">{certificate.manualsTechnician || '—'}</Row>
    <Row title="Engineer remarks">{certificate.engineerRemark || '—'}</Row>
    <Row title="Customer remarks">{certificate.customerRemark || '—'}</Row>
    <Row title="Signature of service engineer"><Signature label="Engineer signature" value={certificate.engineerSignature} /></Row>
    <Row title="Customer signature"><Signature label="Customer signature" value={certificate.customerSignature} /></Row>
  </CertificateFrame></>;
}
