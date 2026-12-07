import { useState } from 'react';
import printStyles from './commissioning-certificate.css?inline';

import brandingStyles from './report-branding.css?inline';

export async function printCertificate(paper) {
  const frame = document.createElement('iframe');
  frame.title = 'Printable commissioning certificate';
  frame.className = 'commissioning-print-frame';
  document.body.append(frame);
  try {
    const doc = frame.contentDocument;
    doc.title = 'Installation and Commissioning Certificate';
    const style = doc.createElement('style');
    style.textContent = printStyles + brandingStyles + '\n@page { size: A4; margin: 10mm; } body { margin: 0; font: 10pt Arial, sans-serif; } .commissioning-paper { gap: 7px; padding: 10px; } .commissioning-cell, .commissioning-row > b { padding: 5px; } .commissioning-row { grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); break-inside: avoid; } .commissioning-cell { border-left: 1px solid #89978e; } .commissioning-written-value { min-height: 1.25em; border-bottom: 1px solid #999; white-space: pre-wrap; } .commissioning-signature svg { height: 38px; } label { display: block; } .commissioning-print-value { display: inline-block; min-width: 100px; min-height: 1em; margin-left: 4px; border-bottom: 1px solid #999; white-space: pre-wrap; }';
    doc.head.append(style);
    const copy = doc.importNode(paper, true);
    const originals = paper.querySelectorAll('input, select, textarea');
    copy.querySelectorAll('input, select, textarea').forEach((control, index) => {
      const source = originals[index];
      const value = doc.createElement('span');
      value.className = 'commissioning-print-value';
      value.textContent = source.tagName === 'SELECT' && source.value ? source.selectedOptions[0].textContent : source.value;
      control.replaceWith(value);
    });
    copy.querySelectorAll('button').forEach(button => button.remove());
    doc.body.append(copy);
    await Promise.all([...copy.querySelectorAll('img')].map(img => img.decode().catch(() => {})));
    frame.contentWindow.print();
  } finally {
    frame.remove();
  }
}

const ocrModule = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js';
const textFields = [
  ['customerName', 'Customer name'], ['siteAddress', 'Installation site address'],
  ['productType', 'Machine name'], ['serialNumber', 'Serial no\\.?'], ['model', 'Model'],
  ['invoiceNumber', 'Invoice number'], ['certificate.partNumber', 'Part no\\.?'],
  ['certificate.manufacturingNumber', 'MFD no\\.?'], ['certificate.softwareVersion', 'S/W version'],
  ['certificate.maintenanceTechnician', 'Preventive maintenance schedule explained to'],
  ['certificate.manualsTechnician', 'Manuals and CDs handed over to'],
  ['trainingRecipientName', 'Training recipient name'], ['trainingRecipientMobile', 'Training recipient mobile'],
  ['engineerRemark', 'Engineer remarks'], ['customerRemark', 'Customer remarks']
];

function parseText(text) {
  const field = label => text.match(new RegExp('^\\s*' + label + '[ \\t:]+([^\\r\\n]+)', 'im'))?.[1].trim();
  const result = {};
  for (const [key, label] of textFields) {
    const value = field(label);
    if (value && /[a-z0-9]/i.test(value) && (key !== 'trainingRecipientMobile' || /^\+?[0-9\s-]{10,16}$/.test(value))) result[key] = value;
  }
  for (const [key, label] of [['certificate.certificateDate', 'Certificate date'], ['invoiceDate', 'Invoice date'], ['installationDate', 'Installation date']]) {
    const value = field(label);
    const iso = value?.match(/^\d{4}-\d{2}-\d{2}$/)?.[0];
    const local = value?.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    const date = iso || (local && [local[3], local[2].padStart(2, '0'), local[1].padStart(2, '0')].join('-'));
    if (date && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date) result[key] = date;
  }
  for (const [key, label] of [['supplyVoltage', 'Supply voltage'], ['neutralEarthVoltage', 'Voltage between neutral and earth'], ['phaseEarthVoltage', 'Voltage between phase and earth']]) {
    const value = field(label + '(?: \\(V\\))?')?.match(/^(\d+(?:\.\d+)?)\s*V?$/i)?.[1];
    if (value && Number(value) <= 1000) result['certificate.' + key] = value;
  }
  for (const [key, label] of [['upsInstalled', 'UPS / CVT installed'], ['trainingGiven', 'Training given'], ['faqExplained', 'Questions explained']]) {
    const value = field(label)?.toLowerCase();
    if (value === 'yes' || value === 'no') result['certificate.' + key] = value;
  }
  const phase = field('Phase')?.match(/^([13])(?: phase)?$/i)?.[1];
  if (phase) result['certificate.phase'] = phase;
  const time = field('Commissioning time(?: \\(IST\\))?');
  if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) result['certificate.commissioningTime'] = time;
  return result;
}

export function CertificateTools({ form, machine, linkedCustomer, setCertificateScan }) {
  const [notice, setNotice] = useState('');
  const [reading, setReading] = useState(false);
  async function readScan(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      event.target.value = '';
      setCertificateScan(null);
      setNotice('Choose a JPEG, PNG or WebP image up to 10 MB.');
      return;
    }

    setCertificateScan(file);
    setReading(true);
    setNotice('Reading certificate…');
    let worker;
    try {
      const { createWorker } = await import(/* @vite-ignore */ ocrModule);
      worker = await createWorker('eng', 1, { workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js' });
      const { data } = await worker.recognize(file);
      const locked = { customerName: linkedCustomer, productType: machine.productType, model: machine.model, serialNumber: machine.serialNumber, invoiceNumber: machine.invoiceNumber, invoiceDate: machine.invoiceDate };
      const extracted = data.confidence >= 60 ? parseText(data.text) : {};
      const values = Object.entries(extracted).filter(([key]) => !locked[key] && (!form.getValues(key) || (['certificate.certificateDate', 'installationDate'].includes(key) && !form.getFieldState(key).isDirty)));
      values.forEach(([key, value]) => form.setValue(key, value, { shouldDirty: true, shouldValidate: true }));
      setNotice(values.length ? 'Review the imported fields against the hardcopy and fill in anything missing before saving.' : 'No fields could be read confidently. Enter the values from the hardcopy.');
    } catch {
      setNotice('Text extraction is unavailable. Enter the values manually. The hardcopy will still be saved.');
    } finally {
      setReading(false);
      if (worker) await worker.terminate();
    }
  }
  return <div className="commissioning-scan">
    <label className="field-label">Upload a completed hardcopy<input type="file" accept="image/jpeg,image/png,image/webp" disabled={reading} onChange={readScan} /></label>
    {notice && <small role="status">{notice}</small>}
  </div>;
}
