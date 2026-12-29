import { expect, test } from '@playwright/test';
import jwt from 'jsonwebtoken';

const api = 'http://127.0.0.1:3100/api';
const headers = (sub: string, tenantId = 'team-tenant') => ({
  Authorization: 'Bearer ' + jwt.sign({ sub, tenantId, role: 'member' }, 'e2e-only-jwt-secret-not-for-production', { expiresIn: '5m' }),
});

test('project teams enforce viewer, editor and admin permissions with tenant isolation', async ({ request }) => {
  const owner = headers('team-owner');
  const project = await (await request.post(api + '/projects', { headers: owner, data: { name: 'Team permissions' } })).json();
  const base = api + '/projects/' + project.data.id;
  const created = await request.post(base + '/teams', { headers: owner, data: { name: 'Readers', role: 'viewer', members: ['reader'] } });
  expect(created.status()).toBe(201);
  const team = (await created.json()).data;
  expect((await request.get(base, { headers: headers('reader') })).status()).toBe(200);
  expect((await request.patch(base, { headers: headers('reader'), data: { name: 'Denied' } })).status()).toBe(403);
  expect((await request.get(base, { headers: headers('reader', 'other-tenant') })).status()).toBe(403);
  expect((await request.get(base + '/teams', { headers: headers('reader') })).status()).toBe(403);
  expect((await request.patch(base + '/teams/' + team.id, { headers: owner, data: { role: 'editor' } })).status()).toBe(200);
  expect((await request.patch(base, { headers: headers('reader'), data: { name: 'Edited' } })).status()).toBe(200);
  expect((await request.delete(base, { headers: headers('reader') })).status()).toBe(403);
  expect((await request.patch(base + '/teams/' + team.id, { headers: owner,
    data: { permissions: ['project:read'] } })).status()).toBe(200);
  expect((await request.patch(base, { headers: headers('reader'), data: { name: 'Denied again' } })).status()).toBe(403);
  expect((await request.patch(base + '/teams/' + team.id, { headers: owner,
    data: { permissions: ['team:manage'] } })).status()).toBe(400);
  const listing = await (await request.get(api + '/projects', { headers: headers('reader') })).json();
  expect(listing.data.some((p: { id: string }) => p.id === project.data.id)).toBeTruthy();
  expect((await request.delete(base + '/teams/' + team.id, { headers: owner })).status()).toBe(204);
  expect((await request.get(base, { headers: headers('reader') })).status()).toBe(403);
});
