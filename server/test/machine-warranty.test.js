import test from 'node:test';
import assert from 'node:assert/strict';
import { addWarrantyMonths, machineWarranty } from '../src/machine-warranty.js';
import { machineValues } from '../src/machine-data-routes.js';
test('warranty expires at the earlier of purchase plus 12 and installation plus 15 calendar months',()=>{
 const first=machineWarranty({purchaseDate:'2026-01-15',installationDate:'2026-06-01'},new Date('2026-12-01'));
 assert.equal(first.warrantyExpiryDate,'2027-01-15');assert.equal(first.warrantyCalculationComplete,true);assert.equal(first.warrantyStatus,'Active');
 assert.equal(machineWarranty({purchaseDate:'2026-06-01',installationDate:'2026-02-01'}).warrantyExpiryDate,'2027-05-01');
 assert.equal(addWarrantyMonths('2024-02-29',12),'2025-02-28');assert.equal(addWarrantyMonths('2025-01-31',15),'2026-04-30');
});
test('expiry day is inclusive in IST and incomplete dates are clearly identified',()=>{
 const machine={purchaseDate:'2025-03-31',installationDate:'2025-03-31'};
 const onExpiry = machineWarranty(machine,new Date('2026-03-31T18:29:59Z'));
 assert.equal(onExpiry.warrantyStatus,'Active');
 assert.equal(onExpiry.warrantyDaysRemaining,0);
 assert.equal(machineWarranty(machine,new Date('2026-03-31T18:30:00Z')).warrantyStatus,'Expired');
 assert.equal(machineWarranty({installationDate:'2026-12-01'},new Date('2026-12-01')).warrantyCalculationComplete,false);
 assert.equal(machineWarranty({}).warrantyExpiryDate,null);
 assert.equal(machineWarranty({invoiceDate:'invalid'}).warrantyExpiryDate,null);
});
test('machine mapping validates and preserves invoice fields',()=>{
 const fields={product:'123456789012345678901234',serialNumber:'SN-1',invoiceNumber:' INV-42 ',invoiceDate:'2026-11-30'};
 assert.equal(machineValues(fields).invoiceNumber,'INV-42');assert.equal(machineValues(fields).invoiceDate.toISOString().slice(0,10),'2026-11-30');
 assert.throws(()=>machineValues({...fields,invoiceDate:'2026-02-30'}));assert.throws(()=>machineValues({...fields,invoiceNumber:'X'.repeat(101)}));
 assert.equal(Object.hasOwn(machineValues({product:fields.product,serialNumber:'OLD'}),'invoiceDate'),false);
});
