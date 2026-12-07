import { z } from 'zod';

const text = max => z.string().trim().max(max).optional();
const date = z.union([z.literal(''), z.string().date()]).optional();
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^$/).optional();
const voltage = z.string().regex(/^(?:\d{1,4}(?:\.\d{1,4})?)?$/).optional();
const coordinate = z.number().finite().min(0).max(1);
const signature = z.array(z.array(z.tuple([coordinate, coordinate])).min(2).max(250)).max(28).optional();

export const serviceReportTemplate = z.object({
  ticketNumber: text(60), customerName: text(200), phone: text(30), address: text(1000),
  product: text(500), model: text(500), serialNumber: text(500), fabricationNumber: text(120), manufacturingDate: text(40),
  customerType: z.enum(['', 'BDS', 'BCS', 'NW', 'OEM/OECD', 'Others']).optional(),
  coverage: z.enum(['', 'WTY', 'AMC', 'Paid Job']).optional(),
  visitType: z.enum(['', 'Pre Installation', 'AMC', 'Service', 'Other']).optional(), otherVisit: text(120),
  installationDate: date, receivedDate: date, receivedTime: time, attendedDate: date, attendedTime: time, completedDate: date, completedTime: time,
  phase: z.enum(['', '1', '3']).optional(), supplyVoltage: voltage, neutralEarthVoltage: voltage,
  problemReported: text(3000), customerRemarks: text(2000),
  callStatus: z.enum(['Call Closed', 'Pending for Spares', 'Under observation', 'Others']),
  customerSignature: signature, engineerSignature: signature,
  stamp: z.object({ filename: z.string().regex(/^[a-f0-9]{32}\.(jpg|png|webp)$/), url: z.string() }).refine(file => file.url === '/uploads/' + file.filename).optional()
});

export const outcomeForCall = status => status === 'Call Closed' ? 'Resolved' : status === 'Pending for Spares' ? 'Follow-up required' : 'In progress';

export function addServiceTemplateSheet(book, rows) {
  const sheet = book.addWorksheet('Service Report Details', { views: [{ state: 'frozen', ySplit: 1 }] });
  const fields = [
    ['ticketNumber', 'Service Ticket No.'], ['product', 'Product'], ['customerName', 'Customer Name'],
    ['address', 'Address'], ['phone', 'Phone'], ['customerType', 'Customer Type'], ['coverage', 'Customer Under'],
    ['visitType', 'Visit Type'], ['otherVisit', 'Other Visit Details'], ['installationDate', 'Installation Date'],
    ['receivedDate', 'Call Received Date'], ['receivedTime', 'Call Received Time (IST)'], ['attendedDate', 'Attended Date'],
    ['attendedTime', 'Attended Time (IST)'], ['completedDate', 'Call Completed Date'], ['completedTime', 'Call Completed Time (IST)'],
    ['model', 'Model'], ['serialNumber', 'Serial No.'], ['fabricationNumber', 'Fab No.'], ['manufacturingDate', 'MFD'],
    ['phase', 'Power Phase'], ['supplyVoltage', 'Supply Voltage (V)'], ['neutralEarthVoltage', 'Neutral to Earth (V)'],
    ['problemReported', 'Problem Reported'], ['diagnosis', 'Problem Diagnosed'], ['workDone', 'Action Taken'],
    ['customerRemarks', 'Customer Remarks'], ['callStatus', 'Call Status'], ['partsUsed', 'Parts Used'], ['followUp', 'Next Steps / Follow-up'],
    ['customerSignature', 'Customer Signature'], ['stamp', 'Customer Stamp'], ['engineerSignature', 'Service Engineer Signature'], ['engineer', 'Engineer']
  ];
  sheet.columns = fields.map(([key, header]) => ({ key, header, width: ['address', 'problemReported', 'diagnosis', 'workDone', 'customerRemarks', 'followUp'].includes(key) ? 44 : 26 }));
  for (const row of rows) {
    const report = row.serviceReport;
    if (!report.template) continue;
    const template = report.template;
    sheet.addRow({
      ...template,
      ticketNumber: row.ticketNumber,
      diagnosis: report.diagnosis, workDone: report.workDone, partsUsed: report.partsUsed, followUp: report.followUp,
      customerSignature: template.customerSignature?.length ? 'Captured' : '',
      engineerSignature: template.engineerSignature?.length ? 'Captured' : '',
      stamp: template.stamp ? 'Attached' : '',
      engineer: report.submittedByName || row.assignedEngineer?.name
    });
  }
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: fields.length } };
}
