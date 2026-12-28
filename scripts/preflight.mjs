import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { PostgresConnection } from '../backend/dist/infrastructure/database/PostgresConnection.js';
import { checkProjectDatabase } from '../backend/dist/infrastructure/project/ProjectMigration.js';
import { projectDatabaseConfig } from '../backend/dist/config.js';
import { loadEnv } from '../backend/dist/config/loadEnv.js';
import { validateConfig, getAuthConfig } from '../backend/dist/config.js';

loadEnv();
const config = validateConfig();
const auth = getAuthConfig();
if (auth.enabled && !auth.apiKey && !auth.jwtSecret) throw new Error('Authentication requires a JWT secret or API key.');
if (!auth.enabled && !['127.0.0.1', '::1', 'localhost'].includes(process.env.TESTFORGE_BIND_HOST)) {
  throw new Error('Set TESTFORGE_BIND_HOST=127.0.0.1 for local development without login.');
}
if (config.persistenceDriver === 'postgres') {
  const registry = new PostgresConnection(projectDatabaseConfig(process.env));
  process.chdir('backend');
  try { await checkProjectDatabase(registry, true); }
  finally { await registry.close(); }
  console.log('PostgreSQL registry and project volume match.');
} else if (existsSync('backend/data/projects/postgres-volume-id')) {
  throw new Error('This volume requires the PostgreSQL project driver.');
}
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE probe (id INTEGER PRIMARY KEY)');
db.close();
console.log('Configuration and SQLite OK. Runtime connections are checked separately.');
console.log({ environment: config.nodeEnv, port: config.port, storage: config.persistenceDriver, auth: auth.enabled });
