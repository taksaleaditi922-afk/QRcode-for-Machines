import { documentPermissions } from './document-permissions.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import { AttendanceProfile } from './attendance-models.js';
import { Engineer, User } from './models.js';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';

const staff = ['engineer', 'sales'];
const schema = new mongoose.Schema({
  kind: { type: String, enum: ['role', 'department', 'user'], required: true },
  target: { type: String, required: true },
  permissions: { type: Map, of: String },
  changes: [{ _id: false, actor: String, actorName: String, feature: String, before: String, after: String, at: Date, action: String }]
});
schema.index({ kind: 1, target: 1 }, { unique: true });
export const AccessPolicy = mongoose.model('AccessPolicy', schema);
const catalogue = [
  ...documentPermissions.map(([label,key]) => ({ key, group: 'Product documents', label, roles: staff })),
  { key: 'attendance.page', group: 'Attendance', label: 'Attendance workspace and records', roles: staff },
  { key: 'attendance.punch', group: 'Attendance', label: 'Punch in, punch out and breaks', roles: staff, editable: staff },
  { key: 'attendance.requests', group: 'Attendance', label: 'Leave and attendance correction requests', roles: staff, editable: staff },
  { key: 'sales.quotations', group: 'Sales', label: 'Quotations', roles: ['sales'], editable: ['sales'] },
  { key: 'installation.submit', label: 'Submit installation reports', roles: ['engineer'], editable: ['engineer'] },
  { key: 'customer.edit', group: 'Sales', label: 'Edit existing customers', roles: ['sales'], editable: ['sales'] },
  { key: 'finance.claims', group: 'Expenses', label: 'Expense claim submission and receipts', roles: staff, editable: staff },
  { key: 'finance.revenue', group: 'Expenses', label: 'Attributed staff revenue', roles: staff },
  { key: 'installation.balance', label: 'Installation customer balance', roles: ['engineer'] },
];
const defaults = role => Object.fromEntries(catalogue.map(item => [item.key, role === 'admin' ? 'edit' : item.editable?.includes(role) ? 'edit' : item.roles.includes(role) ? 'view' : 'hidden']));
const departmentName = (role, profile) => profile?.department?.trim() || (role === 'engineer' ? 'Engineering' : 'Sales');
const departmentKey = name => name.trim().toLowerCase();
const decode = record => Object.fromEntries(Object.entries(record?.permissions || {}).map(([key, mode]) => [key.replaceAll('\uFF0F', '.'), mode]));

async function staffDirectory() {
  const [engineers, sales, profiles] = await Promise.all([
    Engineer.find({ active: true }).select('name').lean(),
    User.find({ role: 'sales', deletedAt: null, active: { $ne: false } }).select('name').lean(),
    AttendanceProfile.find().select('employee department').lean()
  ]);
  const byEmployee = new Map(profiles.map(profile => [String(profile.employee), profile]));
  const employees = [...engineers.map(item => ({ ...item, role: 'engineer' })), ...sales.map(item => ({ ...item, role: 'sales' }))].map(item => {
    const department = departmentName(item.role, byEmployee.get(String(item._id)));
    return { ...item, department, departmentId: departmentKey(department) };
  });
  const departments = new Map();
  for (const employee of employees) {
    const department = departments.get(employee.departmentId) || { id: employee.departmentId, name: employee.department, roles: [], count: 0 };
    department.count++;
    if (!department.roles.includes(employee.role)) department.roles.push(employee.role);
    departments.set(department.id, department);
  }
  return { employees: employees.sort((a, b) => a.department.localeCompare(b.department) || a.name.localeCompare(b.name)), departments: [...departments.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}
const allowedMode = (level, mode) => mode === 'hidden' || (mode === 'view' && level !== 'hidden') || (mode === 'edit' && level === 'edit');

export async function accessFor(user, { inherited = false } = {}) {
  const values = defaults(user.role);
  if (!staff.includes(user.role)) return values;
  const ceilings = { ...values };
  const profile = user.id ? await AttendanceProfile.findOne({ employee: user.id }).select('department').lean() : null;
  const department = departmentKey(departmentName(user.role, profile));
  const targets = [{ kind: 'role', target: user.role }];
  if (user.id) targets.push({ kind: 'department', target: department });
  if (user.id && !inherited) targets.push({ kind: 'user', target: String(user.id) });
  const policies = await AccessPolicy.find({ $or: targets }).lean();
  for (const { kind } of targets) {
    const record = policies.find(policy => policy.kind === kind);
    for (const [key, value] of Object.entries(decode(record))) {
      if (Object.hasOwn(ceilings, key) && allowedMode(ceilings[key], value)) values[key] = value;
    }
  }
  return values;
}

export const requireAccess = (feature, mode = 'view') => asyncHandler(async (req, res, next) => {
  const access = (await accessFor(req.user))[feature];
  if (access !== 'edit' && (mode === 'edit' || access !== 'view')) return res.status(403).json({ message: 'This action is disabled for your account.' });
  next();
});

const fail = (message, status = 422) => Object.assign(new Error(message), { status });
const findTarget = async (kind, target) => {
  if (kind === 'role' && staff.includes(target)) return [target];
  if (kind === 'department') {
    const { departments } = await staffDirectory();
    const department = departments.find(item => item.id === target);
    if (!department) throw fail('Department has no active employees.', 404);
    return department.roles;
  }
  if (kind !== 'user' || !/^[a-f0-9]{24}$/i.test(target)) throw fail('Select an engineer or salesperson.');
  if (await Engineer.exists({ _id: target, active: true })) return ['engineer'];
  if (await User.exists({ _id: target, role: 'sales', deletedAt: null, active: { $ne: false } })) return ['sales'];
  throw fail('Active employee not found.', 404);
};
export const accessRouter = Router();
accessRouter.get('/me', authenticate, allowRoles('admin', 'engineer', 'sales'), asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store').json(await accessFor(req.user));
}));
accessRouter.use(authenticate, allowRoles('admin'));
accessRouter.get('/', asyncHandler(async (_req, res) => {
  res.json({ catalogue, ...await staffDirectory() });
}));
const targetDefaults = roles => Object.fromEntries(catalogue.map(({ key }) => {
  const levels = roles.map(role => defaults(role)[key]);
  return [key, ['edit', 'view', 'hidden'].find(level => levels.includes(level))];
}));
accessRouter.get('/policy/:kind/:target', asyncHandler(async (req, res) => {
  const { kind, target } = req.params;
  const roles = await findTarget(kind, target);
  const record = await AccessPolicy.findOne({ kind, target }).lean();
  const inherited = kind === 'user' ? await accessFor({ role: roles[0], id: target }, { inherited: true }) : null;
  res.json({ permissions: decode(record), inherited, defaults: targetDefaults(roles) });
}));
accessRouter.put('/policy/:kind/:target', asyncHandler(async (req, res) => {
  const { kind, target } = req.params;
  const allowed = targetDefaults(await findTarget(kind, target));
  const { feature, mode } = req.body;
  if (!Object.hasOwn(allowed, feature) || !['inherit', 'hidden', 'view', 'edit'].includes(mode) || (mode === 'view' && allowed[feature] === 'hidden') || (mode === 'edit' && allowed[feature] !== 'edit')) throw fail('That access level is unavailable for this role.');
  const path = 'permissions.' + feature.replaceAll('.', '／');
  const current = await AccessPolicy.findOne({ kind, target }).lean();
  const before = current?.permissions?.[feature.replaceAll('.', '／')] || 'inherit';
  if (before === mode) return res.json({ saved: true });
  const filter = { kind, target, [path]: before === 'inherit' ? { $exists: false } : before };
  const update = {
    ...(mode === 'inherit' ? { $unset: { [path]: 1 } } : { $set: { [path]: mode } }),
    $push: { changes: { actor: req.user.id, actorName: req.user.name, feature, before, after: mode, action: 'permission_changed', at: new Date() } }
  };
  try {
    const result = await AccessPolicy.updateOne(filter, update, { upsert: !current });
    if (!result.matchedCount && !result.upsertedCount) throw fail('Permission changed in another session. Reload and retry.', 409);
  } catch (error) {
    if (error.code === 11000) throw fail('Permission changed in another session. Reload and retry.', 409);
    throw error;
  }
  res.json({ saved: true });
}));
export async function permissionAudit(query) {
  const filter = {};
  if (query.actor) filter['changes.actor'] = String(query.actor);
  if (query.employee) { filter.kind = 'user'; filter.target = String(query.employee); }
  if (query.action) filter['changes.action'] = String(query.action);
  const dates = auditDates(query);
  if (Object.keys(dates).length) filter['changes.at'] = dates;
  return AccessPolicy.aggregate([{ $unwind: '$changes' }, { $match: filter }, { $sort: { 'changes.at': -1 } }, { $limit: 100 }, { $project: { kind: 1, target: 1, changes: 1 } }]);
}
export function auditDates(query) {
  const dates = {};
  for (const [key, operator] of [['from', '$gte'], ['to', '$lt']]) {
    if (!query[key]) continue;
    const date = new Date(String(query[key]) + 'T00:00:00+05:30');
    if (!Number.isFinite(date.getTime())) throw fail('Enter a valid date.');
    if (key === 'to') date.setTime(date.getTime() + 86400000);
    dates[operator] = date;
  }
  return dates;
}
accessRouter.get('/audit', asyncHandler(async (req, res) => res.json({ items: await permissionAudit(req.query) })));
