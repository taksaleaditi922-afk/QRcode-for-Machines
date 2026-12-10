import { matchesPhoneHash } from '../customer-identity.js';
import { createHash } from 'node:crypto';
import { Customer, Machine, Installation, Ticket } from '../models.js';
import { SalesCustomer, SalesOrder } from '../sales-models.js';
import { FinanceAccount } from '../finance-models.js';
export const scanError = (message, status = 401) => Object.assign(new Error(message), { status });
export const phoneKey = value => { const digits = String(value || '').replace(/\D/g, ''); return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits; };
export const phoneHash = value => createHash('sha256').update(phoneKey(value)).digest('hex');
export async function customerPhoneHashValid(customer, type, hash) {
  if(type==='registered' && customer.machine) {const machine=await Machine.findById(customer.machine).select('salesCustomer'); if(machine?.salesCustomer){const linked=await SalesCustomer.findOne({_id:machine.salesCustomer,deletedAt:null});return !!linked && matchesPhoneHash(linked,hash);}}
  return matchesPhoneHash(customer,hash);
}
export async function verifiedMachineSession(payload, enrollment = false) {
  if (payload.role !== (enrollment ? 'machine-enrollment' : 'machine-customer') || !['otp', 'phone-match'].includes(payload.identityVerified) || !payload.machine) throw scanError('Verify your phone to access this machine.');
  const machine = await Machine.findById(payload.machine); if (!machine) throw scanError('Machine not found.', 404);
  if (machine.salesCustomer) {
    const linked = await SalesCustomer.findOne({_id:machine.salesCustomer,deletedAt:null});
    if(!linked || !matchesPhoneHash(linked,payload.phoneHash)) throw scanError('This contact is no longer linked to the customer.',403);
  }
  if (enrollment) {
    const installation = await Installation.findOne({ machine: machine._id });
    if (machine.status !== 'installed' || !installation || (!machine.salesCustomer && !matchesPhoneHash({ mobile: installation.customerMobile, ownerMobile: installation.serviceReport?.ownerMobile, managerMobile: installation.serviceReport?.managerMobile }, payload.phoneHash))) throw scanError('This verification no longer matches the installation.', 403);
    return { machine, installation };
  }
  const customer = await Customer.findOne({ machine: machine._id, deletedAt: null });
  if (machine.status !== 'registered' || !customer || payload.customerId !== customer.id || (!machine.salesCustomer && !matchesPhoneHash(customer, payload.phoneHash))) throw scanError('This session does not match the current customer.', 403);
  return { machine, customer };
}
export async function customerDetails(type, id, staff = true, showRevenue = staff) {
  const customer = await (type === 'crm' ? SalesCustomer : Customer).findOne({ _id: id, deletedAt: null });
  if (!customer) throw scanError('Customer not found.', 404);
  const machines = await Machine.find(type === 'crm' ? { salesCustomer: customer._id } : { $or: [{ _id: customer.machine }, { registeredCustomer: customer._id }] }).select('machineCode productType model serialNumber status createdAt invoiceNumber invoiceDate installationDate coverageStatus extendedWarranty').lean();
  const machineIds = machines.map(m => m._id);
  const [installations, history, orders, ledgers] = await Promise.all([
    Installation.find({ machine: { $in: machineIds } }).select('machine installationDate siteAddress serialNumber model productType engineerName serviceReport.engineerRemark').sort({ installationDate: -1 }).lean(),
    Ticket.find({ $or: [{ machine: { $in: machineIds } }, { 'affectedProducts.machine': { $in: machineIds } }] }).select(staff ? 'ticketNumber machine affectedProducts issueCategory description status priority resolutionNotes createdAt updatedAt' : 'ticketNumber machine affectedProducts issueCategory description status createdAt updatedAt').sort({ createdAt: -1 }).lean(),
    SalesOrder.find({ customer: customer._id, ...(type === 'crm' ? { customerType: { $ne: 'registered' } } : { customerType: 'registered' }) }).select('number status total createdAt').lean(),
    showRevenue ? FinanceAccount.find({ 'revenues.customer': customer._id }).select('revenues').lean() : []
  ]);
  const recordedInvoices = ledgers.flatMap(l => l.revenues.filter(r => String(r.customer) === customer.id && r.customerType === type).map(r => ({ reference: r.reference, amount: r.amount, status: r.status, date: r.date, collectedDate: r.collectedDate })));
  return { customer: { _id: customer._id, recordType: type, name: customer.name, mobile: customer.mobile, address: customer.address, email: customer.email, ...(staff ? { ownerName: customer.ownerName, managerName: customer.managerName, managerMobile: customer.managerMobile, grade: customer.grade, creditDays: customer.creditDays, creditLimit: customer.creditLimit } : {}) }, products: machines.map(machine => { const item = { ...machine, installationDate: machine.installationDate || installations.find(row => String(row.machine) === String(machine._id))?.installationDate }; return item; }), installations, serviceHistory: history, orders, payment: { status: 'not_tracked', ...(showRevenue ? { recordedInvoices } : {}) } };
}
