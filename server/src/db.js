import { config } from './config.js';
import { connectMySql, disconnectMySql } from './mysql-database.js';

export function connectToDatabase() {
  return connectMySql(config.mysqlDatabaseUrl);
}

export function disconnectDatabase() {
  return disconnectMySql();
}
