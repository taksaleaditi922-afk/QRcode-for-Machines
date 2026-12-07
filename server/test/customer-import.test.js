import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import { createMySqlFixture } from './mysql-fixture.js';
import { connectMySql, disconnectMySql } from '../src/mysql-database.js';
import router from '../src/customer-import.js';
import productImport from '../src/product-import.js';
import fieldRouter from '../src/field-routes.js';
import { User, Engineer } from '../src/models.js';
import { SalesCustomer, SalesAudit, Product } from '../src/sales-models.js';
import { config } from '../src/config.js';

test('customer CSV/XLSX templates, preview, import, validation and permissions', { timeout: 120000 }, async () => {
  const database = await createMySqlFixture(); let server;
  try {
    await connectMySql(database.uri);
    const admin = await User.create({ name: 'Import Admin', email: 'import@test.invalid', role: 'admin', passwordHash: 'unused' });
    const sales = await User.create({ name: 'Sales', email: 'sales@test.invalid', role: 'sales', passwordHash: 'unused' });
    const app = express(); app.use('/products/import', productImport); app.use('/import', router); app.use(fieldRouter); app.use((e, req, res, next) => res.status(e.status || 500).json({ message: e.message }));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}/import`;
    const headers = user => user ? { Authorization: 'Bearer ' + jwt.sign({ id: user.id, role: user.role }, config.jwtSecret) } : {};
    const upload = async (content, filename = 'customers.csv', preview = true, user = admin) => {
      const body = new FormData(); body.append('file', new Blob([content]), filename);
      const response = await fetch(base + '?preview=' + preview, { method: 'POST', headers: headers(user), body });
      return { status: response.status, data: await response.json() };
    };
    assert.equal((await fetch(base + '/template')).status, 401);
    assert.equal((await fetch(base + '/template', { headers: headers(sales) })).status, 403);
    const template = await fetch(base + '/template', { headers: headers(admin) }); assert.equal(template.status, 200);
    const workbook = new ExcelJS.Workbook(); await workbook.xlsx.load(Buffer.from(await template.arrayBuffer()));
    const sheet = workbook.getWorksheet('Customers'); assert.equal(sheet.getRow(1).values.includes('name'), true); assert.ok(workbook.getWorksheet('Instructions'));
    sheet.addRow(sheet.getRow(1).values.slice(1).map(k => ({ name: 'Excel Customer', mobile: '9000000020', address: 'Customer workshop Pune', city: 'Pune', state: 'Maharashtra', pinCode: '411001', latitude: 18.52, longitude: 73.85 })[k] ?? ''));
    const xlsx = await workbook.xlsx.writeBuffer();
    assert.equal((await upload(xlsx, 'customers.xlsx')).data.validCount, 1);
    assert.equal(await SalesCustomer.countDocuments(), 0);
    const csv = 'name,mobile,address,latitude,longitude\r\n"Workshop, Pune",+91 9000000010,"Road 1, Pune",18.52,73.85\r\n"Workshop, Pune",9000000010,Pune road,18,73\r\nInvalid,123,Pune road,,\r\nHalf GPS,9000000030,Pune road,18,\r\n';
    const preview = await upload(csv); assert.equal(preview.status, 200); assert.equal(preview.data.validCount, 1); assert.equal(preview.data.skippedCount, 3); assert.equal(await SalesCustomer.countDocuments(), 0);
    assert.equal((await upload(csv, 'customers.csv', false, sales)).status, 403);
    const imported = await upload(csv, 'customers.csv', false); assert.equal(imported.status, 200, imported.data.message); assert.equal(imported.data.importedCount, 1);
    const record = await SalesCustomer.findOne(); assert.equal(record.name, 'Workshop, Pune'); assert.deepEqual(record.geoLocation.coordinates, [73.85, 18.52]); assert.equal(record.createdByName, admin.name); assert.equal(record.changeHistory.length, 1); assert.equal(await SalesAudit.countDocuments({ action: 'import' }), 1);
    assert.equal((await upload(csv)).data.validCount, 0);
    assert.equal((await upload('wrong,headers\nabc,def')).status, 422);
    assert.equal((await upload('name,mobile,address\n')).status, 422);
    assert.equal((await upload('bad', 'old.xls')).status, 422);
    const excelResult = await upload(xlsx, 'customers.xlsx', false); assert.equal(excelResult.status, 200, JSON.stringify(excelResult.data)); assert.equal(excelResult.data.importedCount, 1);
    const excelCustomer = (await SalesCustomer.find()).find(customer => customer.mobile === '9000000020'); assert.equal(excelCustomer.city, 'Pune'); assert.equal(excelCustomer.state, 'Maharashtra'); assert.equal(excelCustomer.pinCode, '411001');
    const noGps = await upload('name,mobile,address\nNo GPS,9000000040,Complete customer address\n', 'customers.csv', false); assert.equal(noGps.status, 200); assert.equal(noGps.data.importedCount, 1); assert.equal((await SalesCustomer.find()).find(customer => customer.mobile === '9000000040').geocodingStatus, 'unavailable');
    const engineer = await Engineer.create({ name: 'Engineer', mobile: '9000000090' });
    for (const person of [sales, { id: engineer.id, role: 'engineer' }]) {
      const response = await fetch(base.replace('/import', '/field/customers'), { headers: headers(person) });
      assert.equal(response.status, 200); const directory = await response.json();
      assert.ok(directory.items.some(c => c.name === 'Workshop, Pune' && c.recordType === 'crm'));
    }
    const productBase = base.replace('/import', '/products/import');
    const productUpload = async (content, commit = false, user = admin, filename = 'products.csv') => {
      const body = new FormData(); body.append('file', new Blob([content]), filename);
      const r = await fetch(productBase + '?preview=' + !commit, { method: 'POST', headers: headers(user), body }); return { status: r.status, data: await r.json() };
    };
    const productCsv = 'name,make,model,price,stock,tax\nAligner,VR1,A1,5000,5,18\nAligner,VR1,A1,5000,5,18\nInvalid,VR1,B1,-2,3,18\nNo Price,VR1,C1,,3,18\n';
    const productPreview = await productUpload(productCsv); assert.equal(productPreview.data.validCount, 1); assert.equal(productPreview.data.skippedCount, 3); assert.equal(await Product.countDocuments(), 0);
    assert.equal((await productUpload(productCsv, true, sales)).status, 403);
    assert.equal((await productUpload(productCsv, true)).data.importedCount, 1);
    assert.equal((await productUpload(productCsv)).data.validCount, 0);
    const product = await Product.findOne(); assert.equal(product.price, 5000); assert.equal(product.stock, 5); assert.equal(await SalesAudit.countDocuments({ entity: 'product', action: 'import' }), 1);
    const pt = await fetch(productBase + '/template', { headers: headers(admin) }); const pw = new ExcelJS.Workbook(); await pw.xlsx.load(Buffer.from(await pt.arrayBuffer()));
    pw.getWorksheet('Products').addRow(['New Product', 'VR1', 'P2', 0, 0]);
    assert.equal((await productUpload(await pw.xlsx.writeBuffer(), true, admin, 'products.xlsx')).data.importedCount, 1);
    assert.equal((await Product.findOne({ model: 'P2' })).tax, 18);
  } finally { if (server) await new Promise(resolve => server.close(resolve)); await disconnectMySql(); await database.stop(); }
});
