import { companySession } from './company-routes.js';
import { matchesPhoneHash } from './customer-identity.js';
import { Customer, Machine } from './models.js';
import { SalesCustomer } from './sales-models.js';
import { QrCode } from './qr/qr-model.js';
import { phoneHash, verifiedMachineSession, customerPhoneHashValid } from './qr/scan-service.js';

export async function serviceTicketSession(user, preferredMachine) {
  if (user.role === 'company-customer') return companySession(user, preferredMachine);
  if (user.role === 'machine-customer') {
    const { machine, customer } = await verifiedMachineSession(user);
    return { machine, customer, customerType: 'registered', products: await ownedServiceProducts(machine, customer, user) };
  }
  if (user.role !== 'qr-customer' || !['otp', 'phone-match'].includes(user.identityVerified) || !['crm', 'registered'].includes(user.customerType)) throw Object.assign(new Error('Verify your customer identity before requesting service.'), { status: 401 });
  const qr = await QrCode.findOne({ code: user.code, status: 'assigned', version: user.assignmentVersion, customerId: user.customerId, customerType: user.customerType });
  const customer = qr && await (user.customerType === 'crm' ? SalesCustomer : Customer).findOne({ _id: user.customerId, deletedAt: null });
  if (!customer || !await customerPhoneHashValid(customer, user.customerType, user.phoneHash)) throw Object.assign(new Error('This QR assignment or customer verification changed. Verify again.'), { status: 403 });
  const relation = user.customerType === 'crm' ? { salesCustomer: customer._id } : { $or: [{ _id: customer.machine }, { registeredCustomer: customer._id }] };
  const products = await Machine.find({ ...relation, status: { $in: ['installed', 'registered'] } }).select('productType serialNumber model status').sort({ createdAt: 1 }).lean();
  const machine = preferredMachine ? products.find(product => String(product._id) === String(preferredMachine)) : products[0];
  if (preferredMachine && !machine) throw Object.assign(new Error('Choose a product linked to this verified customer.'), { status: 403 });
  return { machine, customer, customerType: user.customerType, products };
}

export async function attachTicketCustomers(tickets) {
  const ids = tickets.filter(ticket => ticket.salesCustomer).map(ticket => ticket.salesCustomer);
  if (!ids.length) return tickets;
  const customers = await SalesCustomer.find({ _id: { $in: ids } }).select('name mobile email address');
  for (const ticket of tickets) {
    const owner = customers.find(customer => String(customer._id) === String(ticket.salesCustomer));
    if (owner) ticket.customer = { _id: owner._id, name: owner.name, mobile: owner.mobile, email: owner.email, address: owner.address };
  }
  return tickets;
}

export async function ownedServiceProducts(machine, customer, user) {
  let relation = { $or: [{ _id: machine._id }, { registeredCustomer: customer._id }] };
  if (machine.salesCustomer) {
    const owner = await SalesCustomer.findOne({ _id: machine.salesCustomer, deletedAt: null }).select('mobile ownerMobile managerMobile userMobile contacts');
    if (!owner || !matchesPhoneHash(owner, user.phoneHash)) throw Object.assign(new Error('Customer verification no longer matches this account.'), { status: 403 });
    relation = { salesCustomer: owner._id };
  }
  return Machine.find({ ...relation, status: { $in: ['installed', 'registered'] } }).select('productType serialNumber model status').sort({ createdAt: 1 }).lean();
}

export const serviceProductSnapshot = machine => ({ machine: machine._id, productName: machine.productType || 'Machine', productNumber: machine.serialNumber || '', model: machine.model || '' });
export function ticketProductText(ticket, field) {
  const products = ticket.affectedProducts?.length ? ticket.affectedProducts : [{ productName: ticket.machine?.productType || ticket.machineType, productNumber: ticket.machine?.serialNumber, model: ticket.machine?.model }];
  return products.map(product => product[field] || 'Not recorded').join(', ');
}
