import { spawnSync } from 'node:child_process';
import { vercelBuildEnvironment } from './lib/vercel-api-config.mjs';

const env = vercelBuildEnvironment(process.env);
if (env.VITE_PREVIEW_BACKEND_MISSING === 'true') {
  console.warn('No VITE_API_URL configured. Building a UI preview with a backend setup notice.');
}
const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build:frontend'], {
  env, stdio: 'inherit', shell: process.platform === 'win32',
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
