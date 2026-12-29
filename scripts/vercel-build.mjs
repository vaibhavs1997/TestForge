import { spawnSync } from 'node:child_process';

const env = { ...process.env };
if (env.VITE_API_URL) {
  const url = new URL(env.VITE_API_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname.replace(/\/$/, '') !== '/api') {
    throw new Error('VITE_API_URL must be an HTTPS URL ending in /api without credentials, query or fragment.');
  }
} else {
  env.VITE_PREVIEW_BACKEND_MISSING = 'true';
  console.warn('No VITE_API_URL configured. Building a UI preview with a backend setup notice.');
}
const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build:frontend'], {
  env, stdio: 'inherit', shell: process.platform === 'win32',
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
