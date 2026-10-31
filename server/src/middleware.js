import { User, Engineer } from './models.js';
import jwt from 'jsonwebtoken';
import { validationResult } from 'express-validator';
import { config } from './config.js';

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export async function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ message: 'Sign in to continue.' });
  try { req.user = jwt.verify(token, config.jwtSecret); }
  catch { return res.status(401).json({ message: 'Your session has expired. Please sign in again.' }); }
  try {
    if (['admin', 'service', 'sales'].includes(req.user.role)) {
      const user = await User.findById(req.user.id).select('name role');
      if (!user) return res.status(401).json({ message: 'Account no longer exists. Sign in again.' });
      req.user.role = user.role; req.user.name = user.name;
    } else if (req.user.role === 'engineer') {
      const engineer = await Engineer.findOne({ _id: req.user.id, active: true }).select('name');
      if (!engineer) return res.status(403).json({ message: 'An active engineer account is required.' });
      req.user.name = engineer.name;
    } else if (!['machine-customer', 'machine-enrollment', 'qr-customer', 'verified-customer'].includes(req.user.role)) {
      return res.status(403).json({ message: 'This session role is not permitted.' });
    }
    next();
  } catch(error) { next(error); }
}
export function allowRoles(...roles) {
  return (req, res, next) => roles.includes(req.user?.role) ? next() : res.status(403).json({ message: 'You do not have permission to do that.' });
}

export function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(422).json({ message: errors.array()[0].msg, errors: errors.array() });
  next();
}

export function pageQuery(req) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  return { page, limit, skip: (page - 1) * limit };
}
