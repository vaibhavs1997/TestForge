import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonDistributedLeaseRepository } from './JsonDistributedLeaseRepository.js';

describe('JSON scheduler leases', () => {
  let cwd: string;
  let dir: string;
  beforeEach(() => { cwd = process.cwd(); dir = mkdtempSync(join(tmpdir(), 'tf-lease-')); process.chdir(dir); });
  afterEach(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });
  it('allows one owner during concurrent acquisition and protects renewal and release', async () => {
    const leases = new JsonDistributedLeaseRepository();
    const claims = await Promise.all(Array.from({ length: 8 }, (_, i) => leases.acquire('key', String(i), 30000)));
    expect(claims.filter(Boolean)).toHaveLength(1);
    const owner = String(claims.indexOf(true));
    expect(await leases.renew('key', 'other', 30000)).toBe(false);
    await leases.release('key', 'other');
    expect(await leases.renew('key', owner, 30000)).toBe(true);
    await leases.release('key', owner);
    expect(await leases.acquire('key', 'other', 30000)).toBe(true);
  });
});
