import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BackupService } from '../../interfaces/backup/BackupService.js';
import { rehearseVolumeRestore } from './VolumeRestoreRehearsal.js';

let root = '';
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = ''; });
describe('isolated volume restore rehearsal', () => {
  it('verifies a restored registry and ownership without changing the source', async () => {
    root = mkdtempSync(join(tmpdir(), 'tf-drill-test-'));
    const data = join(root, 'data'); const backups = join(root, 'backups');
    mkdirSync(join(data, 'projects'), { recursive: true });
    mkdirSync(join(data, 'requirements', 'p'), { recursive: true });
    const project = { id: 'p', name: 'Project', projectKey: 'project', createdAt: 1, updatedAt: 1 };
    writeFileSync(join(data, 'projects', 'projects.json'), JSON.stringify([project]));
    const file = join(data, 'requirements', 'p', 'requirements.json');
    writeFileSync(file, JSON.stringify([{ id: 'r', projectId: 'p' }]));
    const backup = await new BackupService({ dataDir: data, backupDir: backups, offline: true }).createBackup();
    expect(await rehearseVolumeRestore(backups, backup.id)).toMatchObject({
      status: 'passed', projects: 1, records: 1, databaseRestoreVerified: false,
    });
    expect(JSON.parse(readFileSync(file, 'utf8'))[0].projectId).toBe('p');
    writeFileSync(join(backups, backup.id, 'data', 'requirements', 'p', 'requirements.json'), '[]');
    await expect(rehearseVolumeRestore(backups, backup.id)).rejects.toThrow('integrity');
  });
  it('checks indirect dataset ownership in restored columns', async () => {
    root = mkdtempSync(join(tmpdir(), 'tf-drill-test-'));
    const data = join(root, 'data'); const backups = join(root, 'backups');
    mkdirSync(join(data, 'projects'), { recursive: true });
    mkdirSync(join(data, 'test-data', 'p'), { recursive: true });
    mkdirSync(join(data, 'test-data', 'dataset'), { recursive: true });
    writeFileSync(join(data, 'projects', 'projects.json'), JSON.stringify([
      { id: 'p', name: 'Project', projectKey: 'project', createdAt: 1, updatedAt: 1 },
    ]));
    writeFileSync(join(data, 'test-data', 'p', 'datasets.json'), JSON.stringify([{ id: 'dataset-1', projectId: 'p' }]));
    writeFileSync(join(data, 'test-data', 'dataset', 'columns.json'), JSON.stringify([{ id: 'c', datasetId: 'dataset-1' }]));
    const service = new BackupService({ dataDir: data, backupDir: backups, offline: true });
    expect((await rehearseVolumeRestore(backups, (await service.createBackup()).id)).records).toBe(2);
    writeFileSync(join(data, 'test-data', 'dataset', 'columns.json'), JSON.stringify([{ id: 'c', datasetId: 'dataset-missing' }]));
    const invalid = await service.createBackup();
    await expect(rehearseVolumeRestore(backups, invalid.id)).rejects.toThrow('dataset ownership');
  });
  it('rejects foreign ownership even when the backup manifest is valid', async () => {
    root = mkdtempSync(join(tmpdir(), 'tf-drill-test-'));
    const data = join(root, 'data'); const backups = join(root, 'backups');
    mkdirSync(join(data, 'projects'), { recursive: true });
    mkdirSync(join(data, 'requirements', 'p'), { recursive: true });
    writeFileSync(join(data, 'projects', 'projects.json'), JSON.stringify([
      { id: 'p', name: 'Project', projectKey: 'project', createdAt: 1, updatedAt: 1 },
    ]));
    writeFileSync(join(data, 'requirements', 'p', 'requirements.json'), JSON.stringify([{ id: 'r', projectId: 'foreign' }]));
    const backup = await new BackupService({ dataDir: data, backupDir: backups, offline: true }).createBackup();
    await expect(rehearseVolumeRestore(backups, backup.id)).rejects.toThrow('ownership');
    await expect(rehearseVolumeRestore(backups, '../escape')).rejects.toThrow();
  });
});
