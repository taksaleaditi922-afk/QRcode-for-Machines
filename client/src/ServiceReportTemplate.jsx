import { Signature } from './CommissioningCertificate.jsx';
import { ReportFooter, ReportLetterhead } from './ReportBranding.jsx';
import './service-report-template.css';

export default function ServiceReportTemplate({ values, onChange, readOnly = false, stampUrl, onSign, onStamp }) {
  function field(key, label, { type = 'text', maxLength = 120, fixed = false, required = false } = {}) {
    const props = {
      value: values[key] ?? '', readOnly: fixed || readOnly, required: required && !readOnly, maxLength,
      onChange: event => onChange?.(key, event.target.value)
    };
    return <label className="field-label service-report-field">{label}
      {readOnly ? <span className="service-report-value">{values[key] || '—'}</span> : type === 'textarea' ? <textarea {...props} rows={3} /> : <input {...props} type={type} />}
    </label>;
  }

  function choices(key, label, options) {
    return <fieldset className="service-report-choices">
      <legend>{label}</legend>
      {options.map(option => <label key={option}>
        <input type="checkbox" checked={values[key] === option} disabled={readOnly} onChange={event => onChange?.(key, event.target.checked ? option : '')} />
        {option === 'Other' ? 'Other Specify' : option}
      </label>)}
    </fieldset>;
  }

  function signature(key, label) {
    return <div className="service-report-signature">
      <strong>{label}</strong>
      {values[key]?.length > 0 && <Signature label={label} value={values[key]} />}
      {key === 'customerSignature' && stampUrl && <img className="service-template-stamp" src={stampUrl} alt="Customer stamp" />}
      {!readOnly && <button type="button" className="button button-outline button-sm" onClick={() => onSign?.(key)}>{values[key]?.length ? 'Update signature' : 'Add signature'}</button>}
      {key === 'customerSignature' && !readOnly && <label className="field-label">Customer stamp <span className="optional">OPTIONAL</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => onStamp?.(event.target.files?.[0] || null)} /></label>}
    </div>;
  }

  return <section className="service-report-sheet" aria-label="Ve R Mobility Service Report">
    <ReportLetterhead />
    <h2>SERVICE REPORT</h2>

    <div className="service-report-grid">
      <div className="service-report-cell service-report-contact">
        {field('customerName', 'Customer Name', { fixed: true })}
        {field('address', 'Address', { fixed: true, type: 'textarea' })}
        {field('phone', 'Phone', { fixed: true, type: 'tel' })}
      </div>
      <div className="service-report-meta">
        <div className="service-report-cell service-report-fields service-report-pair">
          {field('ticketNumber', 'Service Ticket No.', { fixed: true })}
          {field('product', 'Product', { fixed: true })}
        </div>
        <div className="service-report-cell">{choices('customerType', 'Customer Type', ['BDS', 'BCS', 'NW', 'OEM/OECD', 'Others'])}</div>
        <div className="service-report-cell">{choices('coverage', 'Customer Under', ['WTY', 'AMC', 'Paid Job'])}</div>
        <div className="service-report-cell">
          {choices('visitType', 'Visit Type', ['Pre Installation', 'Service', 'AMC', 'Other'])}
          {values.visitType === 'Other' && field('otherVisit', 'Specify other visit type')}
        </div>
        <div className="service-report-cell service-report-fields service-report-pair">
          {field('installationDate', 'Installation Date', { type: 'date', fixed: true })}<span className="service-report-date-spacer" />
          {field('receivedDate', 'Call Received Date', { type: 'date', fixed: true })}
          {field('receivedTime', 'Call Received Time (IST)', { type: 'time', fixed: true })}
          {field('attendedDate', 'Attended Date', { type: 'date' })}
          {field('attendedTime', 'Attended Time (IST)', { type: 'time' })}
          {field('completedDate', 'Call Completed Date', { type: 'date' })}
          {field('completedTime', 'Call Completed Time (IST)', { type: 'time' })}
        </div>
      </div>
    </div>

    <div className="service-report-cell service-report-fields service-report-equipment">
      {field('model', 'Model', { fixed: true })}
      {field('serialNumber', 'Sl.No.', { fixed: true })}
      {field('fabricationNumber', 'Fab No.')}
      {field('manufacturingDate', 'MFD', { maxLength: 40 })}
    </div>
    <div className="service-report-cell service-report-fields service-report-power">
      {choices('phase', 'Power: 1ph or 3ph', ['1', '3'])}
      {field('supplyVoltage', 'Supply Voltage (V)', { maxLength: 12 })}
      {field('neutralEarthVoltage', 'Voltage between Neutral & Earth (V)', { maxLength: 12 })}
    </div>
    <div className="service-report-cell">{field('problemReported', 'Problem Reported', { fixed: true, type: 'textarea' })}</div>
    <div className="service-report-cell">{field('diagnosis', 'Problem Diagnosed', { type: 'textarea', maxLength: 1000, required: true })}</div>
    <div className="service-report-cell">{field('workDone', 'Action Taken', { type: 'textarea', maxLength: 2500, required: true })}</div>
    <div className="service-report-cell service-report-fields service-report-pair">
      {field('customerRemarks', 'Customer Remarks', { type: 'textarea', maxLength: 2000 })}
      {choices('callStatus', 'Call Status', ['Call Closed', 'Pending for Spares', 'Under observation', 'Others'])}
    </div>
    <div className="service-report-cell service-report-fields service-report-pair">
      {signature('customerSignature', 'Customer Signature with Stamp')}
      {signature('engineerSignature', 'Service Engineer Signature')}
    </div>

    <ReportFooter />
  </section>;
}
