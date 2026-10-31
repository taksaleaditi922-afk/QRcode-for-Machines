import { deleteCustomer } from './customer-delete.js';
import { Router } from 'express';
import { body, param } from 'express-validator';
import jwt from 'jsonwebtoken';
import { User, Engineer, Customer } from './models.js';
import { SalesCustomer, Quotation } from './sales-models.js';
import { config } from './config.js';
import { authenticate, asyncHandler, validate } from './middleware.js';
import { customerChange } from './customer-history.js';
const router = Router();
const fail = (message, status) => Object.assign(new Error(message), { status });
router.post('/auth/sales/login', [body('email').isEmail().normalizeEmail(), body('password').isLength({ min: 1, max: 128 }), validate], asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email, role: 'sales' });
  if (!user || !await user.comparePassword(req.body.password)) throw fail('Email or password is incorrect.', 401);
  res.json({ token: jwt.sign({ id: user.id, role: 'sales', name: user.name }, config.jwtSecret, { expiresIn: '8h' }), user: { id: user.id, name: user.name, email: user.email, role: 'sales' } });
}));
router.use('/field', authenticate, asyncHandler(async (req, _res, next) => {
  if (req.user.role === 'engineer') {
    const engineer = await Engineer.findOne({ _id: req.user.id, active: true });
    if (!engineer) throw fail('Active engineer account required.', 403);
    req.fieldUser = { role: 'engineer', name: engineer.name, _id: engineer._id };
  } else {
    const user = await User.findById(req.user.id);
    if (!user || !['admin', 'sales', 'service'].includes(user.role)) throw fail('Field access required.', 403);
    req.fieldUser = user;
  } next();
}));
router.get('/field/session', (req, res) => res.json({ user: { id: String(req.fieldUser._id), role: req.fieldUser.role, name: req.fieldUser.name } }));
router.get('/field/customers', asyncHandler(async (_req, res) => {
  const [crm, registered] = await Promise.all([SalesCustomer.find({ deletedAt: null }).select('-changeHistory').sort({ createdAt: -1 }), Customer.find({ deletedAt: null }).select('name mobile email address ownerName managerName managerMobile location geoLocation locationSource geocodingStatus machine serialNumber model productType __v lastEditedBy lastEditedAt').sort({ createdAt: -1 })]);
  res.json({ items: [...crm.map(c => ({ ...c.toJSON(), recordType: 'crm' })), ...registered.map(c => ({ ...c.toJSON(), version: c.__v || 0, recordType: 'registered' }))] });
}));
const identity = [param('type').isIn(['crm', 'registered']), param('id').isMongoId(), validate];
router.patch('/field/customers/:type/:id', identity, [body('version').isInt({ min: 0 }), body('name').trim().isLength({ min: 2, max: 150 }), body('mobile').matches(/^\+?[\d\s-]{10,16}$/), body('address').trim().isLength({ min: 5, max: 1000 }), body('location.latitude').optional().isFloat({ min: -90, max: 90 }), body('location.longitude').optional().isFloat({ min: -180, max: 180 }), body('grade').optional().isIn(['A', 'B', 'C']), body('creditDays').optional().isInt({ min: 0, max: 365 }), body('creditLimit').optional().isFloat({ min: 0, max: 100000000 }), body('email').optional({ values: 'falsy' }).isEmail(), body('ownerName').optional().isString().isLength({ max: 150 }), body('managerName').optional().isString().isLength({ max: 150 }), body('managerMobile').optional({ values: 'falsy' }).matches(/^\+?[\d\s-]{10,16}$/), validate], asyncHandler(async (req, res) => {
  if (!['admin', 'sales'].includes(req.fieldUser.role)) throw fail('Customer editing is available to sales and admin only.', 403);
  const crm = req.params.type === 'crm'; const Model = crm ? SalesCustomer : Customer;
  const record = await Model.findOne({ _id: req.params.id, deletedAt: null }); if (!record) throw fail('Customer not found.', 404);
  const values = Object.fromEntries(['name', 'mobile', 'address', 'ownerName', 'managerName', 'managerMobile', ...(crm ? ['competitorBrands', 'location', ...(req.fieldUser.role === 'admin' ? ['grade', 'creditDays', 'creditLimit'] : [])] : ['email', 'location'])].filter(k => req.body[k] !== undefined).map(k => [k, req.body[k]]));
  values.mobile = values.mobile.replace(/\D/g, '');
  if (values.location) values.location = Object.fromEntries(['latitude', 'longitude'].filter(k => values.location[k] !== undefined).map(k => [k, Number(values.location[k])]));
  const history = customerChange(record.toObject(), values, req.fieldUser);
  const versionKey = crm ? 'version' : '__v';
  const result = await Model.findOneAndUpdate({ _id: record._id, deletedAt: null, [versionKey]: Number(req.body.version) }, { $set: { ...values, lastEditedBy: req.fieldUser.name, lastEditedAt: history.at }, $inc: { [versionKey]: 1 }, ...(Object.keys(history.changes).length ? { $push: { changeHistory: history } } : {}) }, { new: true, runValidators: true });
  if (!result) throw fail('Customer was edited by someone else. Refresh and review before saving.', 409);
  const output = result.toJSON(); delete output.changeHistory;
  res.json({ ...output, recordType: req.params.type, version: crm ? result.version : result.__v });
}));
router.delete('/field/customers/:type/:id', identity, body('version').isInt({ min: 0 }), validate, asyncHandler(async (req, res) => {
  if (req.fieldUser.role !== 'admin') throw fail('Only admins can delete customers.', 403);
  res.json(await deleteCustomer({ type: req.params.type, id: req.params.id, version: Number(req.body.version), actor: req.fieldUser }));
}));
router.get('/field/customers/:type/:id/history', identity, asyncHandler(async (req, res) => {
  if (req.fieldUser.role !== 'admin') throw fail('Admin access required.', 403);
  const record = await (req.params.type === 'crm' ? SalesCustomer : Customer).findById(req.params.id);
  if (!record) throw fail('Customer not found.', 404);
  res.json({ items: record.changeHistory.map(h => h.toJSON()).reverse() });
}));
router.get('/field/quotations', asyncHandler(async (req, res) => {
  if (!['admin', 'sales'].includes(req.fieldUser.role)) throw fail('Sales access required.', 403);
  const admins = await User.find({ role: 'admin' }).distinct('_id');
  res.json({ items: await Quotation.find({ $or: [{ createdByRole: 'admin' }, { createdByRole: { $exists: false }, salesperson: { $in: admins } }] }).sort({ createdAt: -1 }) });
}));
export default router;
