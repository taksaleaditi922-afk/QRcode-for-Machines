import { connectToDatabase, disconnectDatabase } from './db.js';
import { ensureSystemAdmin } from './system-admin.js';

try {
  await connectToDatabase();
  await ensureSystemAdmin();
  console.info('MySQL schema and administrator are ready.');
} catch (error) {
  console.error(error.code ? 'MySQL initialization failed (' + error.code + ').' : error.message);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
