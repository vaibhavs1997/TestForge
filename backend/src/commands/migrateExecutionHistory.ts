import '../config/bootstrapEnv.js';
import { projectDatabaseConfig } from '../config.js';
import { PostgresConnection } from '../infrastructure/database/PostgresConnection.js';
import { acquireMaintenanceStorageLock } from '../infrastructure/persistence/RuntimeStorageLock.js';
import { migrateExecutionHistory } from '../infrastructure/execution/ExecutionHistoryMigration.js';

async function main() {
  const args = process.argv.slice(2);
  if (args.some(a => !['--apply', '--empty'].includes(a))) throw new Error();
  const release = await acquireMaintenanceStorageLock();
  const db = new PostgresConnection(projectDatabaseConfig(process.env));
  try {
    const result = await migrateExecutionHistory(db, args.includes('--apply'), args.includes('--empty'));
    console.log('Execution history ' + result.status + ' (' + result.count + ' records).');
  } finally { await db.close(); await release(); }
}
main().catch(() => {
  console.error('Execution history migration stopped. Check offline locks, source and database permissions.');
  process.exitCode = 1;
});
