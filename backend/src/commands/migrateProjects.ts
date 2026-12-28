import '../config/bootstrapEnv.js';
import { existsSync } from 'node:fs';
import { projectDatabaseConfig } from '../config.js';
import { PostgresConnection } from '../infrastructure/database/PostgresConnection.js';
import { acquireMaintenanceStorageLock } from '../infrastructure/persistence/RuntimeStorageLock.js';
import { migrateAudit } from '../infrastructure/audit/AuditMigration.js';
import { migrateJobs } from '../infrastructure/jobs/JobMigration.js';
import { migrateWorkspaces } from '../infrastructure/persistence/WorkspaceMigration.js';
import { migrateProjects } from '../infrastructure/project/ProjectMigration.js';

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => !['--apply','--empty','--workspaces','--jobs','--audit'].includes(arg))) throw new Error();
  if (process.env.PERSISTENCE_DRIVER?.trim().toLowerCase() === 'sqlite') {
    console.error('SQLite source migration is unsupported. No changes made.');
    process.exitCode = 1;
    return;
  }
  const release = await acquireMaintenanceStorageLock();
  try {
    const workspaces = args.includes('--workspaces');
    if (!workspaces && !existsSync('data/projects/projects.json') && !args.includes('--empty')) {
      console.error('No projects.json found. Use --empty only for a fresh installation.');
      process.exitCode = 1;
      return;
    }
    if (args.includes('--empty') && (existsSync('data/projects/projects.json') ||
        existsSync(process.env.DB_PATH || 'data/testforge.db'))) throw new Error();
    const db = new PostgresConnection(projectDatabaseConfig(process.env));
    try {
      const result = args.includes('--audit') ? await migrateAudit(db, args.includes('--apply')) : args.includes('--jobs') ? await migrateJobs(db, args.includes('--apply')) : workspaces ? await migrateWorkspaces(db, args.includes('--apply'))
        : await migrateProjects(db, args.includes('--apply'));
      console.log((args.includes('--audit') ? 'Audit events ' : args.includes('--jobs') ? 'Durable jobs ' : workspaces ? 'Workspace data ' : 'Project registry ') + result.status + ' (' + result.count + ' records processed).');
    } finally { await db.close(); }
  } finally { await release(); }
}

main().catch(() => {
  console.error('Project migration stopped. Check the offline lock, source registry, volume binding and database configuration.');
  process.exitCode = 1;
});
