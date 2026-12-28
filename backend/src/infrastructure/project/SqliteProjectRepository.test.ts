import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SqliteProjectRepository } from './SqliteProjectRepository.js';

it.each([true, false])('persists projects and ownership across reopens (legacy=%s)', async legacy => {
  const root = mkdtempSync(join(tmpdir(), 'forge-sqlite-'));
  const file = join(root, 'projects.db');
  if (legacy) {
    const db = new DatabaseSync(file);
    db.exec(`CREATE TABLE projects(id TEXT PRIMARY KEY, name TEXT, project_key TEXT UNIQUE,
      description TEXT, status TEXT, created_at INTEGER, updated_at INTEGER);
      INSERT INTO projects VALUES('old','Old','old',NULL,'active',1,1)`);
    db.close();
  }
  let repo = new SqliteProjectRepository(file);
  try {
    if (legacy) expect(await repo.findById('old')).toMatchObject({ name: 'Old' });
    const project = await repo.create({ name: 'One', projectKey: 'first', ownerId: 'user', tenantId: 'team' });
    await expect(repo.create({ name: 'Duplicate', projectKey: 'first' })).rejects.toThrow('already exists');
    await repo.update(project.id, { name: 'Two' });
    repo.close();
    repo = new SqliteProjectRepository(file);
    expect(await repo.findById(project.id)).toMatchObject({ name: 'Two', ownerId: 'user', tenantId: 'team' });
  } finally {
    repo.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it('refuses malformed SQLite data', () => {
  const root = mkdtempSync(join(tmpdir(), 'forge-sqlite-'));
  const file = join(root, 'bad.db');
  try {
    writeFileSync(file, 'invalid');
    expect(() => new SqliteProjectRepository(file)).toThrow();
  } finally { rmSync(root, { recursive: true, force: true }); }
});
