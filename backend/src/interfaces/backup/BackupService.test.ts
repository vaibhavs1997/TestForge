import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { SqliteProjectRepository } from '../../infrastructure/project/SqliteProjectRepository.js';
import { BackupService } from './BackupService.js';

describe('recoverable backups', () => {
  it('recovers a closed SQLite database alongside JSON from an external backup directory', async () => {
    const root = mkdtempSync(join(tmpdir(), 'testforge-recovery-'));
    const dataDir = join(root, 'data');
    const dbPath = join(dataDir, 'projects.db');
    const previous = process.env.DB_PATH;
    process.env.DB_PATH = dbPath;
    try {
      const service = new BackupService({ dataDir, backupDir: join(root, 'snapshots'), offline: true });
      const repo = new SqliteProjectRepository(dbPath);
      try { await repo.create({ id: 'p', name: 'Saved', ownerId: 'owner' }); }
      finally { repo.close(); }
      const state = join(dataDir, 'state.json');
      writeFileSync(state, '{"runs":1}');
      const backup = await service.createBackup();
      writeFileSync(state, '{"runs":2}');
      writeFileSync(dbPath, 'lost');
      expect((await service.restoreBackup(backup.id)).success).toBe(true);
      const restored = new SqliteProjectRepository(dbPath);
      try { expect(await restored.findById('p')).toMatchObject({ name: 'Saved', ownerId: 'owner' }); }
      finally { restored.close(); }
      expect(JSON.parse(readFileSync(state, 'utf8'))).toEqual({ runs: 1 });
    } finally {
      if (previous === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = previous;
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('preserves exact data, excludes nested backups, verifies corruption, and stages restore', async () => {
    const root = mkdtempSync(join(tmpdir(), 'testforge-backup-'));
    const dataDir = join(root, 'data'); const backupDir = join(dataDir, 'backups');
    const previousDb = process.env.DB_PATH; delete process.env.DB_PATH;
    try {
      mkdirSync(dataDir); const file = join(dataDir, 'state.json');
      const original = JSON.stringify({ token: 'restore-exactly', payload: 'x'.repeat(150000) });
      writeFileSync(file, original);
      const service = new BackupService({ dataDir, backupDir, offline: true });
      const backup = await service.createBackup();
      expect(existsSync(join(backupDir, backup.id, 'data/backups'))).toBe(false);
      expect(readFileSync(join(backupDir, backup.id, 'data/state.json'), 'utf8')).toBe(original);
      writeFileSync(file, 'new-state');
      expect((await new BackupService({dataDir, backupDir}).restoreBackup(backup.id)).success).toBe(false);
      expect(readFileSync(file, 'utf8')).toBe('new-state');
      expect((await service.restoreBackup(backup.id)).success).toBe(true);
      expect(readFileSync(file, 'utf8')).toBe(original);
      expect(service.listBackups()).toHaveLength(1);
      const meta = join(backupDir, backup.id, 'backup.json');
      const valid = readFileSync(meta, 'utf8');
      for (const invalid of [null, { ...backup, id: 'wrong' }, { ...backup, schemaVersion: 'unknown' }, { ...backup, files: [] }, { ...backup, fileCount: 0 }, { ...backup, sizeBytes: -1 }]) {
        writeFileSync(meta, JSON.stringify(invalid));
        expect((await service.restoreBackup(backup.id)).success).toBe(false);
        expect(readFileSync(file, 'utf8')).toBe(original);
      }
      writeFileSync(meta, valid);
      writeFileSync(join(backupDir, backup.id, 'data/state.json'), 'tampered');
      expect((await service.restoreBackup(backup.id)).success).toBe(false);
      expect(readFileSync(file, 'utf8')).toBe(original);
    } finally {
      if (previousDb === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = previousDb;
      rmSync(root, { recursive: true, force: true });
    }
  });
});
