import { User } from './models.js';

// Bootstrap one designated administrator without changing any existing password.
export async function ensureSystemAdmin({ email = process.env.ADMIN_EMAIL || 'admin@example.com', password = process.env.ADMIN_PASSWORD, name = process.env.ADMIN_NAME || 'System Administrator', production = process.env.NODE_ENV === 'production' } = {}) {
  await User.init();
  const designated = await User.findOne({ systemAdmin: true });
  if (designated) {
    if (designated.role !== 'admin' || designated.deletedAt || designated.active === false) throw new Error('The system administrator account must remain active with admin access.');
    return designated;
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error('Set ADMIN_EMAIL to a valid email address.');
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    if (existing.role !== 'admin' || existing.deletedAt || existing.active === false) throw new Error('ADMIN_EMAIL must identify an active administrator or a new account.');
    existing.systemAdmin = true;
    try { await existing.save(); }
    catch (e) { if (e.code === 11000) { const winner = await User.findOne({ systemAdmin: true }); if (winner) return winner; } throw e; }
    return existing;
  }
  const initialPassword = password || (production ? '' : 'ChangeThisPassword123!');
  if (typeof initialPassword !== 'string' || initialPassword.length < 12 || Buffer.byteLength(initialPassword, 'utf8') > 72) throw new Error('Set ADMIN_PASSWORD to 12–72 UTF-8 bytes before creating the system administrator.');
  try {
    return await User.create({ name, email: normalizedEmail, role: 'admin', active: true, systemAdmin: true, passwordHash: await User.hashPassword(initialPassword) });
  } catch (e) {
    if (e.code === 11000) { const winner = await User.findOne({ systemAdmin: true }); if (winner) return winner; }
    throw e;
  }
}
