import test from 'node:test';
import assert from 'node:assert/strict';
import { vercelBuildEnvironment } from './lib/vercel-api-config.mjs';

test('unconfigured previews show the setup notice', () => {
  const input = { OTHER: 'preserved' };
  assert.deepEqual(vercelBuildEnvironment(input), { OTHER: 'preserved', VITE_PREVIEW_BACKEND_MISSING: 'true' });
  assert.deepEqual(input, { OTHER: 'preserved' });
});

test('configured previews normalize the API base and clear the notice', () => {
  assert.deepEqual(vercelBuildEnvironment({ VITE_API_URL: 'https://api.example.com/api/',
    VITE_PREVIEW_BACKEND_MISSING: 'true' }), {
    VITE_API_URL: 'https://api.example.com/api', VITE_PREVIEW_BACKEND_MISSING: 'false',
  });
});

for (const url of ['not-a-url', 'http://api.example.com/api', 'https://user:pass@api.example.com/api',
  'https://api.example.com/api?token=x', 'https://api.example.com/api#fragment', 'https://api.example.com/other']) {
  test('rejects invalid API base ' + url, () => {
    assert.throws(() => vercelBuildEnvironment({ VITE_API_URL: url }), /VITE_API_URL/);
  });
}
