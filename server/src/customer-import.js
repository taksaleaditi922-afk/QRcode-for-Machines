import { Router } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { validationResult } from 'express-validator';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { customerValidators } from './customer-validation.js';
import { Customer } from './models.js';
import { SalesCustomer, SalesAudit } from './sales-models.js';
import { customerChange } from './customer-history.js';
import { point } from './customer-location.js';

const router = Router();
const columns = ['name', 'mobile', 'address', 'city', 'state', 'pinCode', 'latitude', 'longitude', 'ownerName', 'managerName', 'managerMobile', 'source', 'grade', 'creditDays', 'creditLimit', 'competitorBrands'];
const required = ['name', 'mobile', 'address'];
const rules = customerValidators();
const fail = message => Object.assign(new Error(message), { status: 422 });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('file');
const phoneKey = value => { const digits = String(value || '').replace(/\D/g, ''); return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits; };
router.use(authenticate, allowRoles('admin'));
router.get('/template', asyncHandler(async (req, res) => {
  if (req.query.format === 'csv') return res.type('text/csv').attachment('customer-import-template.csv').send('\uFEFF' + columns.join(',') + '\r\n');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Customers', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(key => ({ header: key, key, width: key === 'address' ? 48 : key === 'name' ? 30 : 20 }));
  sheet.getRow(1).height = 30;
  sheet.getRow(1).eachCell(cell => { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: required.includes(cell.value) ? 'FF145C4A' : 'FF57756A' } }; });
  for (const name of ['mobile', 'managerMobile', 'pinCode']) sheet.getColumn(name).numFmt = '@';
  sheet.autoFilter = 'A1:P1';
  const guide = workbook.addWorksheet('Instructions'); guide.columns = [{ width: 26 }, { width: 100 }];
  guide.addRows([['Customer import', 'Fill the Customers sheet, keeping the headers in row 1 unchanged.'], ['Required columns', 'name (2–150 characters), mobile (10–15 digits), address (5–1000 characters).'], ['Phone numbers', 'Use Text format to preserve leading zeros. +91 and spaces are accepted.'], ['Location', 'city, state and pinCode are optional. latitude and longitude are optional, but must be provided together. GPS coordinates make customers visible in Nearby.'], ['Allowed values', 'source: Visit or Phone (default Visit); grade: A, B or C (default B).'], ['Credit', 'creditDays: 0–365; creditLimit: 0–100000000; defaults are 0.'], ['Import limits', 'CSV or .xlsx only, up to 500 customer rows and 5 MB. Save legacy .xls files as .xlsx first.'], ['Duplicates', 'Existing phone numbers and repeated numbers in the file are skipped. Existing customers are never overwritten.'], ['Preview', 'Review row errors before importing valid rows. Empty rows are ignored.'], ['Customer type', 'Imported rows become shared customer contacts. Machine registration and QR linking happen separately.']]);
  guide.getRow(1).font = { bold: true, color: { argb: 'FF145C4A' } }; guide.eachRow(row => { row.alignment = { wrapText: true, vertical: 'top' }; row.height = 38; });
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment('customer-import-template.xlsx').send(Buffer.from(await workbook.xlsx.writeBuffer()));
}));
router.post('/', (req, res, next) => upload(req, res, error => error ? res.status(422).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'File must be 5 MB or smaller.' : 'Upload one CSV or .xlsx file.' }) : next()), asyncHandler(async (req, res) => {
  if (!req.file) throw fail('Choose a CSV or .xlsx file.');
  const workbook = new ExcelJS.Workbook(); let sheet;
  try {
    if (/\.xlsx$/i.test(req.file.originalname)) { await workbook.xlsx.load(req.file.buffer); sheet = workbook.getWorksheet('Customers') || workbook.worksheets[0]; }
    else if (/\.csv$/i.test(req.file.originalname)) sheet = await workbook.csv.read(Readable.from([req.file.buffer]), { map: value => value });
    else throw fail('Use CSV or .xlsx. Save old .xls files as .xlsx first.');
  } catch (error) { throw fail(error.status ? error.message : 'The file could not be read. Download the template and save it as CSV or .xlsx.'); }
  if (!sheet || sheet.rowCount > 501) throw fail('Upload up to 500 customer rows per file.');
  const headers = sheet.getRow(1).values.slice(1).map(value => String(value || '').replace(/^\uFEFF/, '').trim());
  if (required.some(key => !headers.includes(key)) || headers.some(key => !columns.includes(key)) || new Set(headers).size !== headers.length) throw fail('Headers do not match the template. Required: name, mobile, address. Download the template for all supported columns.');
  const existing = await Promise.all([SalesCustomer.find({ deletedAt: null }).select('mobile'), Customer.find({ deletedAt: null }).select('mobile')]);
  const seen = new Set(existing.flat().map(customer => phoneKey(customer.mobile))); const valid = []; const issues = [];
  for (let number = 2; number <= sheet.rowCount; number++) {
    const row = sheet.getRow(number); const values = {};
    if (row.cellCount > headers.length) throw fail(`Row ${number} contains extra columns. Use the template headers.`);
    let unsupported = false;
    headers.forEach((key, index) => { const value = row.getCell(index + 1).value; if (value && typeof value === 'object') unsupported = true; values[key] = value == null ? '' : String(value).trim(); });
    if (Object.values(values).every(value => !value)) continue;
    if (unsupported) { issues.push({ row: number, message: 'Use plain values, not formulas, dates or linked cells.' }); continue; }
    const data = Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== '' && !['latitude', 'longitude'].includes(key)));
    if (values.latitude || values.longitude) {
      if (!values.latitude || !values.longitude || !point({ latitude: values.latitude, longitude: values.longitude })) { issues.push({ row: number, message: 'Provide both valid latitude (-90 to 90) and longitude (-180 to 180).' }); continue; }
      data.location = { latitude: Number(values.latitude), longitude: Number(values.longitude) };
    }
    const check = { body: data }; for (const rule of rules) await rule.run(check);
    const errors = validationResult(check).array();
    if (errors.length) { issues.push({ row: number, message: [...new Set(errors.map(error => error.msg))].join(' ') }); continue; }
    const key = phoneKey(data.mobile);
    if (seen.has(key)) { issues.push({ row: number, message: 'Duplicate phone number: already in the customer directory or an earlier valid row.' }); continue; }
    seen.add(key); data.mobile = data.mobile.replace(/\D/g, ''); valid.push({ row: number, data });
  }
  if (!valid.length && !issues.length) throw fail('The file has no customer rows. Add your data below the headers.');
  if (req.query.preview !== 'false') return res.json({ validCount: valid.length, skippedCount: issues.length, preview: valid.slice(0, 10).map(({ row, data }) => ({ row, name: data.name, mobile: data.mobile, address: data.address })), issues });
  const actor = { _id: req.user.id, name: req.user.name };
  await mongoose.connection.transaction(async session => {
    for (const { data } of valid) {
      const history = customerChange({}, data, actor);
      const record = new SalesCustomer({ ...data, createdBy: actor._id, createdByName: actor.name, lastEditedBy: actor.name, lastEditedAt: history.at, changeHistory: [history] });
      record.$locals.skipImportGeocoding = true;
      if (!data.location) record.geocodingStatus = 'unavailable';
      await record.save({ session });
      await SalesAudit.create([{ entity: 'customer', entityId: record.id, actor: actor._id, action: 'import', after: record.toObject() }], { session });
    }
  });
  res.json({ importedCount: valid.length, skippedCount: issues.length, issues });
}));
export default router;
