import { readdir, readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import mongoose from 'mongoose';
import { MySqlCollection } from './mysql-collection.js';

const schemaDirectory = new URL('./sql/', import.meta.url);

export async function applyMySqlSchema(connection) {
  const files = (await readdir(schemaDirectory)).filter(file => /^\d{3}-[a-z-]+\.sql$/.test(file)).sort();
  for (const file of files) await connection.query(await readFile(new URL(file, schemaDirectory), 'utf8'));
}

class MySqlDatabase {
  constructor(pool) {
    this.pool = pool;
    this.collections = new Map();
  }

  collection(name) {
    if (!this.collections.has(name)) this.collections.set(name, new MySqlCollection(this, name));
    return this.collections.get(name);
  }

  async createCollection(name) { return this.collection(name); }

  async read(options, operation) {
    if (options.session?.mysqlConnection) return operation(options.session.mysqlConnection);
    return operation(this.pool);
  }

  async write(options, operation) {
    if (options.session?.mysqlConnection) return operation(options.session.mysqlConnection);
    return this.transaction(session => operation(session.mysqlConnection));
  }

  async transaction(operation) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query('SELECT id FROM application_write_lock WHERE id = 1 FOR UPDATE');
      const session = { mysqlConnection: connection, inTransaction: () => true };
      const result = await operation(session);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback().catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  }
}

let pool;

export async function connectMySql(uri) {
  if (!uri) throw new Error('Set MYSQL_DATABASE_URL to the MySQL database connection string.');
  const target = new URL(uri);
  if (target.protocol !== 'mysql:' || !target.pathname.slice(1)) throw new Error('MYSQL_DATABASE_URL must identify a MySQL database.');
  const options = { uri, timezone: 'Z', connectTimeout: 5000, allowPublicKeyRetrieval: ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) };
  const bootstrap = await mysql.createConnection({ ...options, multipleStatements: true });
  try { await applyMySqlSchema(bootstrap); }
  finally { await bootstrap.end(); }

  const connection = mongoose.connection;
  pool = mysql.createPool({ ...options, connectionLimit: 10 });
  const database = new MySqlDatabase(pool);
  connection.name = target.pathname.slice(1);
  connection.db = database;
  connection.options = { ...connection.options, autoCreate: true, autoIndex: true };
  connection.transaction = operation => database.transaction(operation);
  connection.onOpen();
  await Promise.all(Object.values(connection.models).map(model => model.init()));
  return database;
}

export async function mysqlHealthy() {
  if (!pool) return false;
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

export async function disconnectMySql() {
  if (!pool) return;
  const active = pool;
  pool = undefined;
  mongoose.connection.onClose(false);
  await active.end();
}
