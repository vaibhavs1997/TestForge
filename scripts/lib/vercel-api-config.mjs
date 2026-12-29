export function vercelBuildEnvironment(input) {
  const env = { ...input };
  if (!env.VITE_API_URL) {
    env.VITE_PREVIEW_BACKEND_MISSING = 'true';
    return env;
  }

  let url;
  try { url = new URL(env.VITE_API_URL); }
  catch { throw new Error('VITE_API_URL must be a valid HTTPS URL ending in /api.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.pathname.replace(/\/$/, '') !== '/api') {
    throw new Error('VITE_API_URL must be an HTTPS URL ending in /api without credentials, query or fragment.');
  }
  env.VITE_API_URL = url.origin + '/api';
  env.VITE_PREVIEW_BACKEND_MISSING = 'false';
  return env;
}
