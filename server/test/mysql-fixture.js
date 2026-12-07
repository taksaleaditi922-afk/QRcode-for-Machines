import { randomBytes } from 'node:crypto';
import { createDB } from 'mysql-memory-server';
import mysql from 'mysql2/promise';

export async function createMySqlFixture() {
  if (process.env.MYSQL_TEST_SERVER_URL) {
    const url = new URL(process.env.MYSQL_TEST_SERVER_URL);
    const name = 'ver_test_' + randomBytes(12).toString('hex');
    const admin = await mysql.createConnection(url.href);
    try {
      await admin.query('CREATE DATABASE `' + name + '`');
    } catch (error) {
      await admin.end();
      throw error;
    }
    url.pathname = '/' + name;
    return {
      uri: url.href,
      async stop() {
        try { await admin.query('DROP DATABASE `' + name + '`'); }
        finally { await admin.end(); }
      }
    };
  }
  const server = await createDB({ version: '8.4.8', xEnabled: 'OFF', downloadBinaryOnce: true });
  return {
    uri: 'mysql://' + server.username + '@127.0.0.1:' + server.port + '/' + server.dbName,
    stop: () => server.stop()
  };
}
