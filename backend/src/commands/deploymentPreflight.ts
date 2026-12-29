import '../config/bootstrapEnv.js';
import { projectDatabaseConfig } from '../config.js';
import { PostgresConnection } from '../infrastructure/database/PostgresConnection.js';
import { deploymentPreflight, type DeploymentTarget } from '../infrastructure/readiness/DeploymentPreflight.js';

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => !['--json', '--single', '--multi'].includes(arg)) ||
      (args.includes('--single') && args.includes('--multi'))) {
    console.error('Usage: deployment:preflight -- [--json] [--single | --multi]');
    process.exitCode = 2;
    return;
  }
  const target: DeploymentTarget = args.includes('--multi') ? 'multi' : 'single';
  let db: PostgresConnection | undefined;
  if (process.env.PERSISTENCE_DRIVER?.trim().toLowerCase() === 'postgres') {
    try { db = new PostgresConnection(projectDatabaseConfig(process.env)); } catch { /* Report invalid configuration. */ }
  }
  try {
    const report = await deploymentPreflight(process.env, target, db);
    if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else {
      console.log('Deployment preflight (' + report.target + ') ' + report.status);
      for (const check of report.checks) console.log(check.status.toUpperCase() + ' ' + check.id + ' — ' + check.detail);
    }
    if (report.status === 'blocked') process.exitCode = 1;
  } finally { await db?.close(); }
}

main().catch(() => {
  console.error('Deployment preflight failed. Check runtime configuration and database availability.');
  process.exitCode = 1;
});
