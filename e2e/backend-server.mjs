// Isolate persisted fixtures from developer data and from other test runs.
if (!process.env.TESTFORGE_E2E_DATA_ROOT) throw new Error('E2E data directory is required');
process.chdir(process.env.TESTFORGE_E2E_DATA_ROOT);
Object.assign(process.env, { TESTFORGE_AUTH_ENABLED: 'true', TESTFORGE_BIND_HOST: '127.0.0.1', MONGODB_URI: '', MONGODB_URL: '', MONGO_URI: '', TESTFORGE_API_KEY: '', DB_PATH: './data/testforge.db', PERSISTENCE_DRIVER: 'json' });
if (process.env.TESTFORGE_E2E_POSTGRES === 'true') {
  const { PostgresConnection } = await import('../backend/dist/infrastructure/database/PostgresConnection.js');
  const { projectDatabaseConfig } = await import('../backend/dist/config.js');
  const { migrateProjects } = await import('../backend/dist/infrastructure/project/ProjectMigration.js');
  const { migrateJobs } = await import('../backend/dist/infrastructure/jobs/JobMigration.js');
  const { migrateWorkspaces } = await import('../backend/dist/infrastructure/persistence/WorkspaceMigration.js');
  const db = new PostgresConnection(projectDatabaseConfig(process.env));
  try {
    await migrateProjects(db, true);
    await migrateWorkspaces(db, true);
    await migrateJobs(db, true);
    process.env.PERSISTENCE_DRIVER = 'postgres';
  } finally { await db.close(); }
}
await import('../backend/dist/index.js');
