import { lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { BackupService } from '../../interfaces/backup/BackupService.js';
import { validateProjectRegistry } from '../project/ProjectMigration.js';
import { collections } from '../persistence/WorkspaceCollections.js';

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

/** Restore into a newly created temporary directory. The source is never modified. */
export async function rehearseVolumeRestore(backupDir: string, id: string) {
  const source = realpathSync(resolve(backupDir));
  if (!statSync(source).isDirectory() || !/^backup-[a-zA-Z0-9-]+$/.test(id)) throw new Error('Invalid backup source.');
  for (const entry of [join(source, id), join(source, id, 'data'), join(source, id, 'backup.json')]) {
    if (lstatSync(entry).isSymbolicLink()) throw new Error('Invalid backup source.');
  }
  const scratch = mkdtempSync(join(tmpdir(), 'testforge-restore-drill-'));
  try {
    const data = join(scratch, 'data');
    if (source === scratch || scratch.startsWith(source + sep)) throw new Error('Unsafe rehearsal directory.');
    const service = new BackupService({ dataDir: data, backupDir: source, offline: true });
    const restored = await service.restoreBackup(id);
    if (!restored.success) throw new Error('Backup integrity or compatibility validation failed.');
    const registry = readJson(join(data, 'projects', 'projects.json'));
    validateProjectRegistry(registry);
    const ids = new Set(registry.map(project => project.id));
    const datasets = new Map<string, string>();
    for (const project of registry) {
      let rows: unknown;
      try { rows = readJson(join(data, 'test-data', project.id, 'datasets.json')); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error; }
      if (!Array.isArray(rows)) throw new Error('Invalid restored datasets.');
      for (const row of rows) {
        if (!row || typeof row.id !== 'string' || row.projectId !== project.id || datasets.has(row.id)) {
          throw new Error('Restored dataset ownership mismatch.');
        }
        datasets.set(row.id, project.id);
      }
    }
    let records = 0;
    for (const [group, types] of Object.entries(collections)) {
      const root = join(data, group);
      let scopes;
      try { scopes = readdirSync(root, { withFileTypes: true }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error; }
      for (const scope of scopes) {
        if (!scope.isDirectory()) throw new Error('Invalid restored collection layout.');
        for (const type of types) {
          const file = join(root, scope.name, type + '.json');
          let value: unknown;
          try { value = readJson(file); }
          catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error; }
          const rows = Array.isArray(value) ? value : [value];
          for (const row of rows) {
            if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Invalid restored record.');
            const owner = (row as { projectId?: unknown }).projectId;
            const indirect = group === 'test-data' && ['columns', 'profiles'].includes(type);
            if (indirect) {
              const datasetId = (row as { datasetId?: unknown }).datasetId;
              const project = typeof datasetId === 'string' ? datasets.get(datasetId) : undefined;
              if (!project || (owner !== undefined && owner !== project) ||
                  (datasetId as string).split('-')[0] !== scope.name) throw new Error('Restored dataset ownership mismatch.');
            }
            if (owner !== undefined && (typeof owner !== 'string' || !ids.has(owner) ||
              (!indirect && owner !== scope.name))) throw new Error('Restored project ownership mismatch.');
            if (!indirect && !ids.has(scope.name)) throw new Error('Restored collection has an unknown project.');
            records++;
          }
        }
      }
    }
    return { status: 'passed' as const, projects: registry.length, records,
      scope: 'volume-only' as const, databaseRestoreVerified: false };
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}
