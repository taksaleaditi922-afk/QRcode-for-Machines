import { seedSales } from './sales-seed.js';
import { ensureSystemAdmin } from './system-admin.js';
import { config } from './config.js';
import { connectToDatabase, disconnectDatabase } from './db.js';
import { Engineer, Machine, User } from './models.js';

await connectToDatabase({ allowMemory: false });
const systemAdmin = await ensureSystemAdmin();
const email = systemAdmin.email;
await Engineer.updateOne({ mobile: '9876543210' }, { $setOnInsert: { name: 'Aarav Mehta', mobile: '9876543210', active: true } }, { upsert: true });
if (await Machine.countDocuments() === 0) {
  await Machine.insertMany([
    { machineCode: 'NEXUS001ABC', qrUrl: `${config.publicUrl}/m/NEXUS001ABC`, status: 'generated', productType: 'Hydraulic Lift', model: 'NL-4000' },
    { machineCode: 'NEXUS002ABC', qrUrl: `${config.publicUrl}/m/NEXUS002ABC`, status: 'generated', productType: 'Wheel Aligner', model: 'WA-200' }
  ]);
}
console.info(`Seed complete. Admin login: ${email}. Sign in as admin to set a password for the seeded engineer.`);
await seedSales();
await disconnectDatabase();
