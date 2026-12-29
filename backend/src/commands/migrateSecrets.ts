import '../config/bootstrapEnv.js';
import { projectDatabaseConfig } from '../config.js';
import { PostgresConnection } from '../infrastructure/database/PostgresConnection.js';
import { acquireMaintenanceStorageLock } from '../infrastructure/persistence/RuntimeStorageLock.js';
import { migrateSecrets, rotateSecrets } from '../infrastructure/security/SecretStoreMigration.js';
import { configuredSecretKey } from '../infrastructure/security/SecretCipher.js';

async function main() {
  const args = process.argv.slice(2);
  if (args.some(a => !['--apply', '--empty', '--rotate'].includes(a)) ||
      (args.includes('--rotate') && args.includes('--empty'))) throw new Error();
  const release = await acquireMaintenanceStorageLock();
  const db = new PostgresConnection(projectDatabaseConfig(process.env));
  try {
    const result = args.includes('--rotate')
      ? await rotateSecrets(db, configuredSecretKey(process.env.TESTFORGE_NEXT_SECRET_STORE_KEY || ''), args.includes('--apply'))
      : await migrateSecrets(db, args.includes('--apply'), args.includes('--empty'));
    console.log('Secret store ' + result.status + ' (' + result.count + ' records).');
  } finally { await db.close(); await release(); }
}
main().catch(() => {
  console.error('Secret operation stopped. Check offline locks, keys, source and database permissions.');
  process.exitCode = 1;
});
