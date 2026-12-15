import { accessFor, requireAccess } from './access-control.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import { randomUUID } from 'node:crypto';
import { authenticate, allowRoles, asyncHandler as expressAsyncHandler } from './middleware.js';
import { EngineerAttendanceRecord as Attendance, Engineer, User } from './models.js';
import { AttendancePolicy as Policy, AttendanceShift as Shift, AttendanceProfile as Profile, AttendanceLeaveType as LeaveType, AttendanceRequest as Request, AttendanceHoliday as Holiday, AttendanceMutationLock as MutationLock } from './attendance-models.js';
import { dateKey, validDate, daysBetween, calculateAttendance, distanceMeters, absenceStatus, validateChanges, validateTimeline } from './attendance-domain.js';
const router = Router();
const fail = (message, status = 422) => { throw Object.assign(new Error(message), { status }); };
const id = value => { if (!mongoose.isValidObjectId(value)) fail('Invalid record ID.'); return value; };
const day = value => { if (!validDate(value)) fail('Use a valid YYYY-MM-DD date.'); return value; };
const reason = value => { if (typeof value !== 'string' || !value.trim() || value.length > 2000) fail('Provide remarks (up to 2000 characters).'); return value.trim(); };
const optionalReason = value => value == null || value === '' || (typeof value === 'string' && !value.trim()) ? '' : reason(value);
// Serialize mutations across API processes, including leave quota checks and decisions.
// A renewable lease recovers after a process exits. Responses wait for lock release.
const asyncHandler = fn => expressAsyncHandler(async (req, res) => {
  if (req.method === 'GET') return fn(req, res);
  const owner = randomUUID();
  try { await MutationLock.findOneAndUpdate({ _id: 'attendance', expiresAt: { $lt: new Date() } }, { owner, expiresAt: new Date(Date.now() + 60000) }, { upsert: true, new: true }); }
  catch (e) { if (e.code === 11000) fail('Another attendance update is being saved. Retry shortly.', 409); throw e; }
  const heartbeat = setInterval(() => { MutationLock.updateOne({ _id: 'attendance', owner }, { expiresAt: new Date(Date.now() + 60000) }).catch(() => {}); }, 10000);
  const json = res.json; let payload, responded = false;
  res.json = function (body) { payload = body; responded = true; return this; };
  try { await fn(req, res); }
  finally { clearInterval(heartbeat); res.json = json; await MutationLock.updateOne({ _id: 'attendance', owner }, { expiresAt: new Date(0) }); }
  if (responded) res.json(payload);
});
const audit = (req, action, before, after, remarks = '') => ({ actor: req.user.id, action, at: new Date(), before, after, remarks });
router.use(authenticate, allowRoles('admin', 'engineer', 'sales'), requireAccess('attendance.page'));
const admin = allowRoles('admin');
const staff = allowRoles('engineer', 'sales');
router.delete('/employees/:role/:id', admin, asyncHandler(async (req, res) => {
  const employeeId = id(req.params.id), role = req.params.role;
  if (!['engineer', 'sales', 'service', 'admin'].includes(role)) fail('Choose a valid employee type.');
  if (employeeId === String(req.user.id)) fail('You cannot delete your own account.', 409);
  if (!await User.exists({ _id: req.user.id, role: 'admin', deletedAt: null, active: { $ne: false } })) fail('Active admin access required.', 403);
  if (role === 'admin' && await User.countDocuments({ role: 'admin', deletedAt: null, active: { $ne: false } }) <= 1) fail('Keep at least one active administrator.', 409);
  const Model = role === 'engineer' ? Engineer : User;
  if (role !== 'engineer' && await User.exists({ _id: employeeId, systemAdmin: true })) fail('The default system administrator cannot be deleted.', 409);
  const item = await Model.findOneAndUpdate({ _id: employeeId, deletedAt: null, ...(role === 'engineer' ? {} : { role }) }, { $set: { active: false, deletedAt: new Date(), deletedBy: req.user.id, deletedByName: req.user.name } }, { new: true });
  if (!item) fail('Employee not found or already removed.', 404);
  res.json({ message: 'Employee deleted. Attendance and job history retained.' });
}));
async function policy() { return await Policy.findOne({ key: 'company' }).lean() || new Policy().toObject(); }
function punchRules(settings, profile) {
  const site = profile.locationRestriction;
  return site?.enabled ? { ...settings, gpsRequired: true, selfieRequired: true, geofenceRadius: site.radius, officeLatitude: site.latitude, officeLongitude: site.longitude, locationName: site.name || 'Assigned work location' } : { ...settings, gpsRequired: true, locationName: settings.geofenceRadius > 0 ? 'Office location' : 'Captured location' };
}
async function employee(employeeId, role) {
  id(employeeId);
  if (!['engineer', 'sales'].includes(role)) fail('Invalid employee type.');
  const person = role === 'engineer' ? await Engineer.findOne({ _id: employeeId, active: true }).lean() : await User.findOne({ _id: employeeId, role: 'sales', deletedAt: null, active: { $ne: false } }).select('name role').lean();
  if (!person) fail('Active employee not found.', 404);
  return person;
}
async function assigned(employeeId) {
  const profile = await Profile.findOne({ employee: employeeId }).lean() || {};
  const shift = (profile.shift ? await Shift.findById(profile.shift).lean() : null) || await Shift.findOne({ employees: String(employeeId) }).sort({ _id: 1 }).lean() || (profile.department ? await Shift.findOne({ departments: profile.department }).sort({ _id: 1 }).lean() : null);
  return { profile, shift: shift || {} };
}
async function saveRow(row, req, action, before, remarks, requestId) {
  validateTimeline(row);
  row.audit.push({ ...audit(req, action, before, row.toObject(), remarks), requestId });
  // Exclude nested audit history from snapshots to keep document growth linear.
  delete row.audit[row.audit.length - 1].after.audit;
  if (before) delete row.audit[row.audit.length - 1].before.audit;
  try { await row.save(); } catch (e) { if (e.name === 'VersionError' || e.code === 11000) fail('Attendance changed. Refresh and try again.', 409); throw e; }
  return row;
}
router.get('/context', asyncHandler(async (req, res) => {
  const access = await accessFor(req.user);
  const showRequests = access['attendance.requests'] !== 'hidden';
  const requestFilter = req.user.role === 'admin' ? {} : { employee: req.user.id };
  const [settings, shifts, leaveTypes, holidays, requests, profiles, requestTotal] = await Promise.all([policy(), Shift.find().sort({ _id: 1 }).lean(), LeaveType.find().lean(), Holiday.find().sort({ dateKey: 1 }).lean(), showRequests ? Request.find(requestFilter).sort({ createdAt: -1, _id: -1 }).limit(100).lean() : [], req.user.role === 'admin' ? Profile.find().lean() : Profile.find({ employee: req.user.id }).lean(), showRequests ? Request.countDocuments(requestFilter) : 0]);
  const result = { settings, shifts, holidays, profiles, ...(showRequests ? { leaveTypes, requests, requestTotal } : {}), canPunch: access['attendance.punch'] === 'edit', canSubmitRequests: access['attendance.requests'] === 'edit' };
  if (req.user.role === 'admin') {
    const [engineers, sales] = await Promise.all([Engineer.find({ active: true }).select('name').lean(), User.find({ role: 'sales', deletedAt: null, active: { $ne: false } }).select('name').lean()]);
    result.employees = [...engineers.map(e => ({ ...e, role: 'engineer' })), ...sales.map(e => ({ ...e, role: 'sales' }))];
  } else {
    result.assigned = await assigned(req.user.id);
    result.punchPolicy = punchRules(settings, result.assigned.profile);
    const open = await Attendance.findOne({ engineer: req.user.id, punchInAt: { $exists: true }, punchOutAt: null }).sort({ dateKey: -1 }).lean();
    result.openRecord = open ? { ...open, ...calculateAttendance(open) } : null;
    result.todayRecord = await Attendance.findOne({ engineer: req.user.id, dateKey: dateKey() }).lean();
    if (showRequests) {
      const year = dateKey().slice(0, 4);
      const approved = await Request.find({ employee: req.user.id, kind: 'leave', status: 'approved', from: { $gte: year + '-01-01', $lte: year + '-12-31' } }).lean();
      result.balances = leaveTypes.map(t => ({ ...t, remaining: t.annualDays - approved.filter(r => String(r.leaveType) === String(t._id)).reduce((n, r) => n + daysBetween(r.from, r.to), 0) }));
    }
  }
  res.json(result);
}));
router.get('/requests', requireAccess('attendance.requests'), asyncHandler(async (req, res) => {
  const page = Number(req.query.page || 1);
  if (!Number.isInteger(page) || page < 1 || page > 100000) fail('Invalid request history page.');
  const filter = req.user.role === 'admin' ? {} : { employee: req.user.id };
  const items = await Request.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 100).limit(100).lean();
  res.json({ items, page });
}));
router.get('/records', asyncHandler(async (req, res) => {
  const from = day(req.query.from || dateKey().slice(0, 7) + '-01'), to = day(req.query.to || dateKey());
  if (daysBetween(from, to) < 1 || daysBetween(from, to) > 366) fail('Choose a date range up to 366 days.');
  const settings = await policy();
  let people;
  if (req.user.role === 'admin') {
    const [engineers, sales] = await Promise.all([Engineer.find({ active: true }).select('name').lean(), User.find({ role: 'sales', deletedAt: null, active: { $ne: false } }).select('name').lean()]);
    people = [...engineers.map(e => ({ ...e, role: 'engineer' })), ...sales.map(e => ({ ...e, role: 'sales' }))];
    if (req.query.employee) people = people.filter(p => String(p._id) === req.query.employee);
    if (req.query.role) people = people.filter(p => p.role === req.query.role);
  } else people = [{ _id: req.user.id, name: req.user.name, role: req.user.role }];
  if (people.length * daysBetween(from, to) > 20000) fail('Narrow the employee or date filter (maximum 20,000 rows).');
  const ids = people.map(p => p._id);
  const [rows, profiles, shifts, holidays, leaves] = await Promise.all([Attendance.find({ engineer: { $in: ids }, dateKey: { $gte: from, $lte: to } }).lean(), Profile.find({ employee: { $in: ids } }).lean(), Shift.find().sort({ _id: 1 }).lean(), Holiday.find({ dateKey: { $gte: from, $lte: to } }).lean(), Request.find({ employee: { $in: ids }, kind: 'leave', status: 'approved', from: { $lte: to }, to: { $gte: from } }).lean()]);
  const lookup = new Map(rows.map(r => [String(r.engineer) + r.dateKey, r]));
  let items = []; const matchedPeople = new Set();
  for (const person of people) {
    const profile = profiles.find(p => String(p.employee) === String(person._id)) || {};
    if (req.query.department && profile.department !== req.query.department || req.query.branch && profile.branch !== req.query.branch) continue;
    matchedPeople.add(String(person._id));
    const shift = shifts.find(s => String(s._id) === String(profile.shift)) || shifts.find(s => s.employees.includes(String(person._id))) || shifts.find(s => profile.department && s.departments.includes(profile.department)) || {};
    for (let time = Date.parse(from); time <= Date.parse(to); time += 86400000) {
      const key = new Date(time).toISOString().slice(0, 10);
      const row = lookup.get(String(person._id) + key);
      const item = row || { engineer: person._id, engineerName: person.name, employeeRole: person.role, dateKey: key, department: profile.department, branch: profile.branch, shiftSnapshot: shift, audit: [] };
      const absence = absenceStatus(key, settings, shift, holidays, leaves.filter(l => String(l.employee) === String(person._id)));
      const result = row ? { ...calculateAttendance(row, settings, shift), ...(!row.punchInAt && absence === 'leave' ? { status: 'leave' } : {}) } : { ...calculateAttendance(item, settings, shift), status: absence };
      items.push({ ...item, employeeRole: item.employeeRole || 'engineer', shiftName: item.shiftSnapshot?.name || shift.name || 'Default (09:30–18:30)', ...result });
    }
  }
  if (req.query.status) items = items.filter(i => i.status === req.query.status);
  const report = req.query.report;
  if (report === 'late') items = items.filter(i => i.lateMinutes > 0);
  if (report === 'early') items = items.filter(i => i.earlyMinutes > 0);
  if (report === 'overtime') items = items.filter(i => i.overtimeMinutes > 0);
  if (report === 'absence') items = items.filter(i => i.status === 'absent');
  if (report === 'leave') items = items.filter(i => i.status === 'leave');
  if (report === 'corrections') items = items.filter(i => i.audit?.some(a => ['correction', 'manual'].includes(a.action)));
  items.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || a.engineerName.localeCompare(b.engineerName));
  const summary = { totalEmployees: matchedPeople.size, present: items.filter(i => ['present', 'working', 'on-break', 'half-day'].includes(i.status)).length, absent: items.filter(i => i.status === 'absent').length, late: items.filter(i => i.lateMinutes > 0).length, halfDays: items.filter(i => i.status === 'half-day').length, leave: items.filter(i => i.status === 'leave').length, working: items.filter(i => i.status === 'working').length, onBreak: items.filter(i => i.status === 'on-break').length, overtimeMinutes: items.reduce((n, i) => n + i.overtimeMinutes, 0) };
  if (req.query.format) {
    if (req.user.role !== 'admin') fail('Admin access required.', 403);
    const columns = ['dateKey', 'engineer', 'engineerName', 'employeeRole', 'department', 'branch', 'shiftName', 'punchInAt', 'punchOutAt', 'grossMinutes', 'breakMinutes', 'netMinutes', 'lateMinutes', 'earlyMinutes', 'overtimeMinutes', 'status', 'remarks'];
    const safe = value => /^[=+@\-\t\r]/.test(String(value ?? '')) ? "'" + value : value ?? '';
    if (req.query.format === 'xlsx') { const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet('Attendance'); sheet.columns = columns.map(k => ({ header: k, key: k, width: 22 })); items.forEach(i => sheet.addRow(Object.fromEntries(columns.map(k => [k, safe(i[k])])))); res.attachment('attendance.xlsx'); await book.xlsx.write(res); return res.end(); }
    if (req.query.format !== 'csv') fail('Unsupported export format.');
    res.attachment('attendance.csv').type('text/csv').send([columns, ...items.map(i => columns.map(k => safe(i[k])))].map(r => r.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\r\n')); return;
  }
  res.json({ items, summary });
}));
router.post('/punch/:action', staff, requireAccess('attendance.punch', 'edit'), asyncHandler(async (req, res) => {
  const action = req.params.action, now = new Date();
  if (!['in', 'out', 'break-start', 'break-end'].includes(action)) fail('Invalid attendance action.');
  const settings = await policy(); const { profile, shift } = await assigned(req.user.id);
  let row = await Attendance.findOne({ engineer: req.user.id, punchInAt: { $exists: true }, punchOutAt: null }).sort({ dateKey: -1 });
  if (action === 'in') {
    if (row) fail('An open workday already exists. Punch out or request a correction.', 409);
    if (await Request.exists({ employee: req.user.id, kind: 'leave', status: 'approved', from: { $lte: dateKey(now) }, to: { $gte: dateKey(now) } })) fail('Approved leave covers today. Contact admin to regularise attendance.', 409);
    if (await Attendance.exists({ engineer: req.user.id, dateKey: dateKey(now) })) fail('Attendance already exists for today. Request a correction.', 409);
  } else if (!row) fail('Punch in before this action.', 409);
  if (row && now - row.punchInAt > 36 * 3600000) fail('This workday needs an attendance correction.', 409);
  const rules = punchRules(row?.policySnapshot || settings, profile);
  if (['in', 'out'].includes(action)) {
    const location = req.body.location, photo = req.body.photo;
    if (location && (!Number.isFinite(location.latitude) || !Number.isFinite(location.longitude) || Math.abs(location.latitude) > 90 || Math.abs(location.longitude) > 180 || location.accuracy != null && (!Number.isFinite(location.accuracy) || location.accuracy < 0))) fail('Invalid GPS coordinates.');
    if ((rules.gpsRequired || rules.geofenceRadius > 0) && !location) fail('GPS is required. Allow location permission and retry.');
    if (rules.geofenceRadius > 0 && distanceMeters(location, { latitude: rules.officeLatitude, longitude: rules.officeLongitude }) > rules.geofenceRadius) fail('Your location is outside the office geofence.', 403);
    if (rules.selfieRequired && !photo) fail('A selfie is required.');
    if (photo && (!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(photo.filename) || photo.url !== '/uploads/' + photo.filename)) fail('Use an uploaded attendance image.');
    if (action === 'in') row = new Attendance({ engineer: req.user.id, engineerName: req.user.name, employeeRole: req.user.role, department: profile.department, branch: profile.branch, dateKey: dateKey(now), punchInAt: now, punchInLocation: location ? { ...location, name: rules.locationName || 'Office location' } : undefined, punchInPhoto: photo, policySnapshot: rules, shiftSnapshot: shift });
  }
  const before = row.isNew ? null : row.toObject();
  if (action === 'out') { row.punchOutAt = now; row.punchOutLocation = req.body.location ? { ...req.body.location, name: rules.locationName || 'Office location' } : undefined; row.punchOutPhoto = req.body.photo; const open = row.breaks.find(b => !b.end); if (open) open.end = now; }
  if (action === 'break-start') { if (row.breaks.some(b => !b.end)) fail('A break is already active.', 409); row.breaks.push({ start: now }); }
  if (action === 'break-end') { const open = row.breaks.find(b => !b.end); if (!open) fail('No active break.', 409); open.end = now; }
  await saveRow(row, req, action, before);
  res.json({ item: { ...row.toObject(), ...calculateAttendance(row.toObject()) } });
}));
router.post('/requests', staff, requireAccess('attendance.requests', 'edit'), asyncHandler(async (req, res) => {
  const kind = req.body.kind; if (!['leave', 'correction'].includes(kind)) fail('Invalid request kind.');
  const from = day(req.body.from), to = day(req.body.to || from);
  if (daysBetween(from, to) < 1 || daysBetween(from, to) > 366 || from.slice(0, 4) !== to.slice(0, 4)) fail('Choose dates within one calendar year, up to 366 days.');
  if (kind === 'leave') {
    if (!await LeaveType.exists({ _id: id(req.body.leaveType) })) fail('Leave type not found.', 404);
    if (await Request.exists({ employee: req.user.id, kind, status: { $in: ['pending', 'approved'] }, from: { $lte: to }, to: { $gte: from } })) fail('An overlapping leave request already exists.', 409);
  } else { if (to !== from) fail('Corrections apply to one day.'); validateChanges(req.body.changes); }
  const item = await Request.create({ employee: req.user.id, employeeRole: req.user.role, employeeName: req.user.name, kind, from, to, leaveType: kind === 'leave' ? req.body.leaveType : undefined, changes: kind === 'correction' ? req.body.changes : undefined, reason: reason(req.body.reason) });
  res.status(201).json({ item });
}));
async function correct(req, employeeId, role, key, changes, remarks, requestId) {
  const person = await employee(employeeId, role); validateChanges(changes);
  let row = await Attendance.findOne({ engineer: employeeId, dateKey: key });
  if (requestId && row?.audit.some(a => a.requestId === requestId)) return row;
  const before = row?.toObject();
  if (!row) { const { profile, shift } = await assigned(employeeId); row = new Attendance({ engineer: employeeId, engineerName: person.name, employeeRole: role, dateKey: key, department: profile.department, branch: profile.branch, shiftSnapshot: shift, policySnapshot: await policy() }); }
  Object.assign(row, changes);
  if (row.punchInAt && !row.punchOutAt && await Attendance.exists({ engineer: employeeId, _id: { $ne: row._id }, punchInAt: { $exists: true }, punchOutAt: null })) fail('Another open workday exists. Close it first.', 409);
  if (row.punchOutAt) for (const b of row.breaks) if (!b.end) b.end = row.punchOutAt;
  return saveRow(row, req, before ? 'correction' : 'manual', before, remarks, requestId);
}
router.post('/manual', admin, asyncHandler(async (req, res) => {
  const row = await correct(req, id(req.body.employee), req.body.role, day(req.body.dateKey), req.body.changes, optionalReason(req.body.reason)); res.json({ item: row });
}));
router.post('/requests/:id/decision', admin, asyncHandler(async (req, res) => {
  if (!['approved', 'rejected'].includes(req.body.status)) fail('Choose approved or rejected.');
  const item = await Request.findById(id(req.params.id)); if (!item) fail('Request not found.', 404);
  if (item.status !== 'pending') fail('Request already decided.', 409);
  const remarks = reason(req.body.remarks);
  if (req.body.status === 'rejected' && item.kind === 'correction' && await Attendance.exists({ engineer: item.employee, 'audit.requestId': item.id })) fail('This correction was already applied. Complete its approval.', 409);
  if (req.body.status === 'approved') {
    if (item.kind === 'correction') await correct(req, item.employee, item.employeeRole, item.from, item.changes, `Request ${item.id}: ${remarks}`, item.id);
    else {
      const type = await LeaveType.findById(item.leaveType); if (!type) fail('Leave type no longer exists.', 409);
      const used = await Request.find({ employee: item.employee, kind: 'leave', leaveType: item.leaveType, status: 'approved', from: { $gte: item.from.slice(0, 4) + '-01-01', $lte: item.from.slice(0, 4) + '-12-31' } }).lean();
      if (used.reduce((n, r) => n + daysBetween(r.from, r.to), 0) + daysBetween(item.from, item.to) > type.annualDays) fail('Insufficient annual leave balance.', 409);
      if (await Attendance.exists({ engineer: item.employee, dateKey: { $gte: item.from, $lte: item.to }, punchInAt: { $exists: true } })) fail('Attendance exists during this leave. Correct it before approval.', 409);
    }
  }
  item.status = req.body.status; item.decidedBy = req.user.id; item.decidedAt = new Date(); item.decisionRemarks = remarks;
  try { await item.save(); } catch (e) { if (e.name === 'VersionError') fail('Request already changed. Refresh.', 409); throw e; }
  res.json({ item });
}));
router.put('/settings', admin, asyncHandler(async (req, res) => {
  const allowed = ['gpsRequired', 'selfieRequired', 'geofenceRadius', 'officeLatitude', 'officeLongitude', 'graceMinutes', 'earlyGraceMinutes', 'fullDayMinutes', 'halfDayMinutes', 'overtimeAfterMinutes', 'overtimeEnabled', 'breaksPaid', 'maxBreakMinutes', 'automaticAbsent', 'weeklyOffs'];
  if (Object.keys(req.body).some(k => !allowed.includes(k))) fail('Unsupported policy setting.');
  const values = { ...await policy(), ...req.body };
  for (const k of ['gpsRequired', 'selfieRequired', 'overtimeEnabled', 'breaksPaid', 'automaticAbsent']) if (typeof values[k] !== 'boolean') fail('Invalid boolean policy setting.');
  for (const k of ['geofenceRadius', 'graceMinutes', 'earlyGraceMinutes', 'fullDayMinutes', 'halfDayMinutes', 'overtimeAfterMinutes', 'maxBreakMinutes']) if (!Number.isFinite(values[k]) || values[k] < 0 || values[k] > 100000) fail('Invalid numeric policy setting.');
  if (values.fullDayMinutes < 1 || values.halfDayMinutes > values.fullDayMinutes) fail('Half-day threshold must not exceed full-day threshold.');
  if (!Number.isFinite(values.officeLatitude) || Math.abs(values.officeLatitude) > 90 || !Number.isFinite(values.officeLongitude) || Math.abs(values.officeLongitude) > 180) fail('Invalid office coordinates.');
  validateOffs(values.weeklyOffs);
  const result = await Policy.findOneAndUpdate({ key: 'company' }, { $set: req.body }, { upsert: true, new: true, runValidators: true }); res.json({ item: result });
}));
function validateOffs(values) { if (!Array.isArray(values) || values.some(v => !Number.isInteger(v) || v < 0 || v > 6)) fail('Weekly offs must use weekday numbers 0–6.'); }
router.put('/shifts/:id', admin, asyncHandler(async (req, res) => {
  const b = req.body;
  if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 100 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.end)) fail('Provide shift name and valid start/end times.');
  for (const k of ['graceMinutes', 'fullDayMinutes', 'halfDayMinutes']) if (!Number.isFinite(b[k]) || b[k] < 0 || b[k] > 1440) fail('Shift minutes must be between 0 and 1440.');
  if (b.fullDayMinutes < 1 || b.halfDayMinutes > b.fullDayMinutes) fail('Invalid shift thresholds.'); validateOffs(b.weeklyOffs);
  if (!Array.isArray(b.employees) || b.employees.some(e => !mongoose.isValidObjectId(e)) || !Array.isArray(b.departments) || b.departments.some(d => typeof d !== 'string' || d.length > 100)) fail('Invalid shift assignments.');
  const data = Object.fromEntries(['name', 'start', 'end', 'graceMinutes', 'fullDayMinutes', 'halfDayMinutes', 'weeklyOffs', 'employees', 'departments'].map(k => [k, b[k]]));
  const item = req.params.id === 'new' ? await Shift.create(data) : await Shift.findByIdAndUpdate(id(req.params.id), data, { new: true, runValidators: true }); if (!item) fail('Shift not found.', 404);
  await Shift.updateMany({ _id: { $ne: item._id } }, { $pull: { employees: { $in: data.employees }, departments: { $in: data.departments } } });
  res.json({ item });
}));
router.put('/profiles/:id', admin, asyncHandler(async (req, res) => {
  const employeeId = id(req.params.id); await employee(employeeId, req.body.role);
  for (const k of ['department', 'branch']) if (typeof req.body[k] !== 'string' || req.body[k].length > 100) fail('Invalid department or branch.');
  if (req.body.shift && !await Shift.exists({ _id: id(req.body.shift) })) fail('Shift not found.', 404);
  let locationRestriction;
  if (req.body.locationRestriction !== undefined) {
    const site = req.body.locationRestriction;
    if (!site || typeof site.enabled !== 'boolean') fail('Choose whether location restriction is enabled.');
    if (site.enabled && (typeof site.name !== 'string' || !site.name.trim() || site.name.length > 150 || !Number.isFinite(site.latitude) || Math.abs(site.latitude) > 90 || !Number.isFinite(site.longitude) || Math.abs(site.longitude) > 180 || !Number.isFinite(site.radius) || site.radius < 1 || site.radius > 100000)) fail('Set a location name, valid coordinates and radius between 1 and 100,000 metres.');
    locationRestriction = site.enabled ? { enabled: true, name: site.name.trim(), latitude: site.latitude, longitude: site.longitude, radius: site.radius } : { enabled: false };
  }
  res.json({ item: await Profile.findOneAndUpdate({ employee: employeeId }, { role: req.body.role, department: req.body.department, branch: req.body.branch, shift: req.body.shift || null, ...(locationRestriction ? { locationRestriction } : {}) }, { upsert: true, new: true, runValidators: true }) });
}));
router.post('/leave-types', admin, asyncHandler(async (req, res) => {
  if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.length > 100 || typeof req.body.paid !== 'boolean' || !Number.isFinite(req.body.annualDays) || req.body.annualDays < 0 || req.body.annualDays > 366) fail('Provide name, paid/unpaid and annual allowance (0–366).');
  res.status(201).json({ item: await LeaveType.create({ name: req.body.name.trim(), paid: req.body.paid, annualDays: req.body.annualDays }) });
}));
router.put('/holidays/:day', admin, asyncHandler(async (req, res) => { const key = day(req.params.day); if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.length > 150) fail('Provide a holiday name.'); res.json({ item: await Holiday.findOneAndUpdate({ dateKey: key }, { name: req.body.name.trim() }, { upsert: true, new: true, runValidators: true }) }); }));
router.delete('/holidays/:day', admin, asyncHandler(async (req, res) => { await Holiday.deleteOne({ dateKey: day(req.params.day) }); res.json({ message: 'Holiday removed.' }); }));
export default router;
