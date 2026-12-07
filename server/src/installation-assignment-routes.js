import { InstallationRequest, installationRequestReference } from './installation-requests.js';
import { accessFor } from './access-control.js';
import { Router } from 'express';
import { param } from 'express-validator';
import { EngineerNotification } from './models.js';
import { Customer, Machine } from './models.js';
import { SalesCustomer, SalesOrder } from './sales-models.js';
import { allowRoles, asyncHandler, authenticate, validate } from './middleware.js';

const router = Router();

router.get('/engineer/assigned-installations', authenticate, allowRoles('engineer'), asyncHandler(async (req, res) => {
  const legacyOrders = await SalesOrder.find({ engineer: req.user.id, installationStatus: { $in: ['Assigned', 'In progress'] } })
    .select('number customer customerModel customerType quotation machines engineer installationStatus assignedAt')
    .populate('quotation', 'number')
    .lean();
  const legacyMachineIds = legacyOrders.flatMap(order => order.machines);
  const machines = await Machine.find({
    status: 'generated',
    $or: [{ assignedEngineer: req.user.id }, { _id: { $in: legacyMachineIds } }]
  }).sort({ assignedAt: -1, createdAt: -1 }).lean();
  const relatedOrders = await SalesOrder.find({ machines: { $in: machines.map(machine => machine._id) } })
    .select('number customer customerModel customerType quotation machines engineer installationStatus assignedAt')
    .populate('quotation', 'number')
    .lean();
  const customerIds = [
    ...machines.map(machine => machine.salesCustomer || machine.registeredCustomer).filter(Boolean),
    ...relatedOrders.map(order => order.customer).filter(Boolean)
  ];
  const [crmCustomers, registeredCustomers] = await Promise.all([
    SalesCustomer.find({ _id: { $in: customerIds } }).select('name mobile address'),
    Customer.find({ _id: { $in: customerIds } }).select('name mobile address').lean()
  ]);
  const customerMap = new Map([
    ...crmCustomers.map(customer => {
      const data = customer.toJSON({ getters: true });
      return [String(data._id), data];
    }),
    ...registeredCustomers.map(customer => [String(customer._id), customer])
  ]);
  const requests = await InstallationRequest.find({ _id: { $in: machines.map(machine => machine.installationRequest).filter(Boolean) } })
    .select('customerName mobile address').lean();
  const requestMap = new Map(requests.map(record => [String(record._id), record]));
  const legacyOrderIds = new Set(legacyOrders.map(order => String(order._id)));
  const items = machines.flatMap(machine => {
    const order = relatedOrders.find(candidate => candidate.machines.some(id => String(id) === String(machine._id)));
    const installationRequest = requestMap.get(String(machine.installationRequest));
    if (!order && !installationRequest) return [];
    const isLegacyAssignment = !machine.assignedEngineer && legacyOrderIds.has(String(order?._id));
    if (String(machine.assignedEngineer || (isLegacyAssignment ? order.engineer : '')) !== String(req.user.id)) return [];
    const customerId = machine.salesCustomer || machine.registeredCustomer || order?.customer;
    return [{
      ...machine,
      orderId: String(order?._id || installationRequest._id),
      orderNumber: order?.number || installationRequestReference(installationRequest._id),
      quotation: order?.quotation,
      customer: installationRequest ? { _id: installationRequest._id, name: installationRequest.customerName, mobile: installationRequest.mobile, address: installationRequest.address } : customerMap.get(String(customerId)) || null,
      installationStatus: machine.installationStatus === 'Unassigned'
        ? (isLegacyAssignment ? order.installationStatus : 'Assigned')
        : machine.installationStatus || (isLegacyAssignment ? order.installationStatus : 'Assigned'),
      assignedAt: machine.assignedAt || order?.assignedAt
    }];
  });
  res.json({ items });
}));

router.post('/engineer/assigned-installations/:id/start', authenticate, allowRoles('engineer'), [
  param('id').isMongoId(),
  validate
], asyncHandler(async (req, res) => {
  if ((await accessFor(req.user))['installation.submit'] !== 'edit') return res.status(403).json({ message: 'Installation submission is disabled for this account.' });
  const machine = await Machine.findOne({ _id: req.params.id, status: 'generated' });
  if (!machine) return res.status(404).json({ message: 'Assigned installation not found.' });
  const order = await SalesOrder.findOne({ machines: machine._id }).select('engineer installationStatus');
  const legacyAssigned = !machine.assignedEngineer && order?.engineer && String(order.engineer) === String(req.user.id);
  if (String(machine.assignedEngineer || (legacyAssigned ? order.engineer : '')) !== String(req.user.id)) {
    return res.status(404).json({ message: 'Assigned installation not found.' });
  }
  machine.assignedEngineer = req.user.id;
  machine.installationStatus = 'In progress';
  await machine.save();
  res.json({ machineId: machine.id, installationStatus: machine.installationStatus });
}));

router.get('/engineer/notifications', authenticate, allowRoles('engineer'), asyncHandler(async (req, res) => {
  const [unreadCount, items] = await Promise.all([
    EngineerNotification.countDocuments({ engineer: req.user.id, readAt: null }),
    EngineerNotification.find({ engineer: req.user.id }).sort({ createdAt: -1 }).limit(50).lean()
  ]);
  res.json({ unreadCount, items });
}));

router.post('/engineer/notifications/:id/read', authenticate, allowRoles('engineer'), [
  param('id').isMongoId(),
  validate
], asyncHandler(async (req, res) => {
  const notification = await EngineerNotification.findOneAndUpdate(
    { _id: req.params.id, engineer: req.user.id, readAt: null },
    { $set: { readAt: new Date() } },
    { new: true }
  );
  if (!notification && !await EngineerNotification.exists({ _id: req.params.id, engineer: req.user.id })) {
    return res.status(404).json({ message: 'Notification not found.' });
  }
  res.json({ message: 'Notification marked as read.' });
}));

export default router;
