const columns = [
  ['reference', 'Certificate reference', 23], ['machineCode', 'Machine code', 24],
  ['customer', 'Customer', 26], ['address', 'Installation address', 44],
  ['product', 'Machine name', 26], ['partNumber', 'Part number', 19], ['serial', 'Serial number', 22],
  ['manufacturingNumber', 'MFD number', 19], ['model', 'Model', 20], ['softwareVersion', 'Software version', 20],
  ['invoiceNumber', 'Invoice number', 20], ['invoiceDate', 'Invoice date', 16],
  ['certificateDate', 'Certificate date', 17], ['installationDate', 'Installation date', 17],
  ['commissioningTime', 'Commissioning time (IST)', 24], ['phase', 'Power phase', 14],
  ['supplyVoltage', 'Supply voltage (V)', 19], ['neutralEarthVoltage', 'Neutral to earth (V)', 22], ['phaseEarthVoltage', 'Phase to earth (V)', 22],
  ['upsInstalled', 'UPS / CVT installed', 20], ['engineer', 'Installed by', 23],
  ['trainingGiven', 'Training given', 17], ['trainee', 'Training recipient', 23], ['faqExplained', 'Questions explained', 21],
  ['maintenanceTechnician', 'Maintenance explained to', 28], ['manualsTechnician', 'Manuals handed over to', 28],
  ['customerSigner', 'Customer signer', 23], ['engineerSignature', 'Engineer signature', 20],
  ['customerSignature', 'Customer signature', 21], ['seal', 'Customer seal', 17],
  ['remarks', 'Engineer remarks', 42], ['customerRemark', 'Customer remarks', 42], ['notes', 'Commissioning notes', 42]
];

const yesNo = value => value === 'yes' ? 'Yes' : value === 'no' ? 'No' : '';
const captured = value => value?.length ? 'Captured' : '';

export function addCommissioningSheet(workbook, records) {
  const sheet = workbook.addWorksheet('Commissioning Certificates', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(([key, header, width]) => ({ key, header, width }));
  for (const record of records) {
    const certificate = record.commissioningCertificate;
    if (!certificate) continue;
    sheet.addRow({
      ...certificate,
      reference: 'INS-' + String(record._id).slice(-8).toUpperCase(),
      machineCode: record.machine?.machineCode,
      customer: record.customerName,
      address: record.siteAddress,
      product: record.productType,
      serial: record.serialNumber,
      model: record.model,
      installationDate: record.installationDate?.toISOString().slice(0, 10),
      phase: Number(certificate.phase),
      upsInstalled: yesNo(certificate.upsInstalled),
      engineer: record.engineerName,
      trainingGiven: yesNo(certificate.trainingGiven),
      trainee: record.serviceReport?.trainingRecipientName,
      faqExplained: yesNo(certificate.faqExplained),
      engineerSignature: captured(certificate.engineerSignature),
      customerSignature: captured(certificate.customerSignature),
      seal: certificate.seal ? 'Attached' : '',
      remarks: record.serviceReport?.engineerRemark,
      customerRemark: record.serviceReport?.customerRemark,
      notes: record.commissioningNotes
    });
  }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF145C4A' } };
  header.height = 28;
  header.alignment = { vertical: 'middle', wrapText: true };
}
