import { expect, test } from '@playwright/test';
import jwt from 'jsonwebtoken';

const url = 'http://127.0.0.1:3100/api/admin/diagnostics';
const token = (projects: string | string[], role: string) => ({
  Authorization: 'Bearer ' + jwt.sign({ sub: 'diagnostics-test', projects, role },
    'e2e-only-jwt-secret-not-for-production', { expiresIn: '5m' }),
});

test('incident diagnostics require global administrative access', async ({ request }) => {
  expect((await request.get(url)).status()).toBe(401);
  expect((await request.get(url, { headers: token(['project'], 'admin') })).status()).toBe(403);
  expect((await request.get(url, { headers: token('*', 'member') })).status()).toBe(403);
  const response = await request.get(url + '?windowMinutes=15', { headers: token('*', 'admin') });
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  const data = (await response.json()).data;
  expect(data).toMatchObject({ scope: 'process', windowMinutes: 15 });
  expect(typeof data.requests).toBe('number');
  expect((await request.get(url + '?windowMinutes=1000', { headers: token('*', 'admin') })).status()).toBe(400);
});
