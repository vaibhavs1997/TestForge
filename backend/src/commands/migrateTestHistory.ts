import '../config/bootstrapEnv.js';
import { projectDatabaseConfig } from '../config.js';
import { PostgresConnection } from '../infrastructure/database/PostgresConnection.js';
import { acquireMaintenanceStorageLock } from '../infrastructure/persistence/RuntimeStorageLock.js';
import { migrateTestHistory } from '../infrastructure/test-case-history/TestCaseHistoryMigration.js';

async function main() {
  const args = process.argv.slice(2);
  if (args.some(a => !['--apply','--empty'].includes(a))) throw new Error();
  const release = await acquireMaintenanceStorageLock();
  const db = new PostgresConnection(projectDatabaseConfig(process.env));
  try {
    const result = await migrateTestHistory(db, args.includes('--apply'), args.includes('--empty'));
    console.log('Test history ' + result.status + ' (' + result.count + ' versions).');
  } finally { await db.close(); await release(); }
}
main().catch(() => {
  console.error('Test history migration stopped. Check the offline lock, source data, project registry and database permissions.');
  process.exitCode = 1;
});
